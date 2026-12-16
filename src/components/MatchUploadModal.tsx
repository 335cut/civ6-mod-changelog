import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SAMPLE_MOD_EXPORT_TEXT } from '../data/demo-matches';
import type {
  MatchDetailItem,
  ParsedModMatchPayload,
  StatsGroup,
  VictoryType,
} from '../types/match-stats';
import {
  createStatsGroupApi,
  extractModExportsFromLogText,
  loadSavedUploadPasscode,
  parseModExportPayload,
  saveUploadPasscode,
  uploadMatchReportApi,
  VICTORY_TYPE_LABELS,
  type ExtractedLogMatchItem,
} from '../utils/match-stats-api';
import {
  AlertCircleIcon,
  CloseIcon,
  CopyIcon,
  PlusIcon,
  SparklesIcon,
  UploadIcon,
} from './Icons';

const CIV6_LUA_LOG_DIR =
  "%LOCALAPPDATA%\\Firaxis Games\\Sid Meier's Civilization VI\\Logs";

interface MatchUploadModalProps {
  groups: readonly StatsGroup[];
  defaultGroupId: string;
  cloudReady: boolean;
  onGroupCreated: (group: StatsGroup) => void;
  onUploaded: (matchId: string, groupId: string) => void;
  onPreviewOffline: (detail: MatchDetailItem) => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

/**
 * 上传群车战报（支持一键解析 Mod 导出战报码、弹窗内快速新建群分馆、云端入库或本地离线复盘预览）
 */
export const MatchUploadModal: React.FC<MatchUploadModalProps> = ({
  groups,
  defaultGroupId,
  cloudReady,
  onGroupCreated,
  onUploaded,
  onPreviewOffline,
  onNotify,
  onClose,
}) => {
  const [rawText, setRawText] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState(
    () =>
      (defaultGroupId && defaultGroupId !== 'all'
        ? defaultGroupId
        : groups[0]?.id) ?? ''
  );
  const [title, setTitle] = useState('');
  const [winningTeam, setWinningTeam] = useState<string>('');
  const [victoryType, setVictoryType] = useState<VictoryType>('gg');
  const [uploadedBy, setUploadedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [passcode, setPasscode] = useState(() => loadSavedUploadPasscode());

  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [busyGroup, setBusyGroup] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDraggingLog, setIsDraggingLog] = useState(false);
  const [logMatches, setLogMatches] = useState<ExtractedLogMatchItem[]>([]);
  const [selectedLogIdx, setSelectedLogIdx] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const parsedResult = useMemo(() => {
    if (!rawText.trim()) {
      return null;
    }
    return parseModExportPayload(rawText);
  }, [rawText]);

  const parsedData: ParsedModMatchPayload | null = parsedResult?.ok
    ? (parsedResult.data ?? null)
    : null;

  // 解析成功后自动填充默认标题、胜方队伍与胜利方式
  useEffect(() => {
    if (!parsedData) {
      return;
    }
    setTitle((prev) => prev || parsedData.title);
    setVictoryType(parsedData.victoryType);
    setWinningTeam((prev) =>
      prev !== ''
        ? prev
        : parsedData.winningTeam !== null
          ? String(parsedData.winningTeam)
          : ''
    );
  }, [parsedData]);

  const teamOptions = useMemo(() => {
    if (!parsedData) {
      return [];
    }
    const map = new Map<number, string[]>();
    for (const p of parsedData.players) {
      const list = map.get(p.team) ?? [];
      list.push(`${p.playerName}(${p.leaderName})`);
      map.set(p.team, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [parsedData]);

  const applyRawMatchPayload = (text: string) => {
    setError(null);
    setTitle('');
    setWinningTeam('');
    setRawText(text);
  };

  const handleReadClipboard = async () => {
    setError(null);
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      setError('当前浏览器不支持一键读取剪贴板，请直接点击下方输入框按 Ctrl + V 粘贴。');
      return;
    }
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        setError('剪贴板为空，请先在游戏内按 Ctrl+Shift+T 点击「导出本局战报」。');
        return;
      }
      setLogMatches([]);
      applyRawMatchPayload(clip);
      onNotify('已从剪贴板读取战报数据');
    } catch {
      setError('浏览器拒绝读取剪贴板权限，请点击输入框后手动按 Ctrl + V 粘贴。');
    }
  };

  const handleParseLogFile = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const extracted = extractModExportsFromLogText(text);
      if (extracted.length === 0) {
        // 兼容直接选择仅含单个 JSON 文本的文件
        const direct = parseModExportPayload(text);
        if (direct.ok) {
          setLogMatches([]);
          applyRawMatchPayload(text);
          onNotify(`已从「${file.name}」读取战报数据`);
          return;
        }
        setError(
          `在「${file.name}」中未找到 TPVP_MATCH_V1 战报记录（对局自然结算或在局内按 Ctrl+Shift+T 导出后会自动写入 Lua.log）。`
        );
        return;
      }
      setLogMatches(extracted);
      setSelectedLogIdx(0);
      applyRawMatchPayload(extracted[0].rawPayload);
      onNotify(
        extracted.length > 1
          ? `已从「${file.name}」提取 ${extracted.length} 场战报，默认选中最新一场`
          : `已从「${file.name}」自动提取本局战报`
      );
    } catch {
      setError(`读取文件「${file.name}」失败，请确认文件未被独占占用。`);
    }
  };

  const handleCopyLogDir = async () => {
    try {
      await navigator.clipboard.writeText(CIV6_LUA_LOG_DIR);
      onNotify('已复制日志目录路径，在选文件弹窗地址栏 Ctrl+V 回车即可直达 Lua.log');
    } catch {
      onNotify(`日志路径：${CIV6_LUA_LOG_DIR}`);
    }
  };

  const handleCreateQuickGroup = async () => {
    setError(null);
    if (!newGroupName.trim()) {
      setError('请填写新群名称（如：主群 4v4 车队）。');
      return;
    }
    if (!passcode.trim()) {
      setError('新建群分馆需要先填写下方「群管上传口令」。');
      return;
    }
    setBusyGroup(true);
    try {
      const res = await createStatsGroupApi(
        newGroupName.trim(),
        newGroupDesc.trim(),
        passcode.trim()
      );
      if (!res.ok || !res.data?.group) {
        setError(res.error ?? '创建群分馆失败。');
        return;
      }
      saveUploadPasscode(passcode.trim());
      onGroupCreated(res.data.group);
      setSelectedGroupId(res.data.group.id);
      setNewGroupName('');
      setNewGroupDesc('');
      setCreatingGroup(false);
      onNotify(`已新建群分馆「${res.data.group.name}」`);
    } finally {
      setBusyGroup(false);
    }
  };

  const buildFinalPayload = (): (ParsedModMatchPayload & {
    groupId: string;
    uploadedBy: string;
    notes: string;
  }) | null => {
    if (!parsedData) {
      return null;
    }
    const resolvedWinTeam =
      winningTeam === '' || winningTeam === 'draw' ? null : Number(winningTeam);
    const updatedPlayers = parsedData.players.map((p) => ({
      ...p,
      isWinner:
        resolvedWinTeam !== null ? p.team === resolvedWinTeam : false,
    }));
    return {
      ...parsedData,
      title: title.trim() || parsedData.title,
      winningTeam: resolvedWinTeam,
      victoryType: resolvedWinTeam === null ? 'draw' : victoryType,
      players: updatedPlayers,
      groupId: selectedGroupId || 'local-preview',
      uploadedBy: uploadedBy.trim(),
      notes: notes.trim(),
    };
  };

  const handleOfflinePreview = () => {
    setError(null);
    const final = buildFinalPayload();
    if (!final) {
      setError('请先粘贴有效的 Mod 导出战报数据。');
      return;
    }
    const groupName =
      groups.find((g) => g.id === final.groupId)?.name ?? '本地离线预览';
    onPreviewOffline({
      ...final,
      groupName,
      modCount: final.mods.length,
    });
    onNotify('已在本地生成本局完整复盘与曲线预览（未写入云端）');
    onClose();
  };

  const handleSubmitCloud = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const final = buildFinalPayload();
    if (!final) {
      setError(parsedResult?.error ?? '请先粘贴有效的 Mod 导出战报数据。');
      return;
    }
    if (!selectedGroupId) {
      setError('请选择所属群分馆（若还没有群，请点右侧「+ 新建群」）。');
      return;
    }
    if (!passcode.trim()) {
      setError('请填写群管上传口令以写入云端数据库。');
      return;
    }

    setSubmitting(true);
    try {
      const res = await uploadMatchReportApi(final, passcode.trim());
      if (!res.ok || !res.data) {
        setError(res.error ?? '上传战报失败，请检查口令或网络。');
        return;
      }
      saveUploadPasscode(passcode.trim());
      onUploaded(res.data.matchId, selectedGroupId);
      onNotify(`群车战报已入库（${res.data.playerCount} 名玩家数据已同步至全群排行榜）`);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-upload-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-panel blacklist-modal stats-upload-modal">
        <div className="modal-header">
          <div className="modal-title-group">
            <h2 id="match-upload-title" className="modal-title">
              <UploadIcon size={16} />
              <span>上传群车战报（Mod 导出解析入库）</span>
            </h2>
            <p className="modal-subtitle">
              局内按 <strong>Ctrl+Shift+T</strong> 或左上角 TP 点「导出本局战报」，回到这里点「读取剪贴板」或直接拖入 <code>Lua.log</code> 即可 1 秒解析入库。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <CloseIcon />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmitCloud(e)} className="modal-form">
          <div className="modal-body">
            {/* 步骤 1：粘贴战报数据 / 读取剪贴板 / 拖入 Lua.log */}
            <div
              className={`form-field stats-import-zone${isDraggingLog ? ' is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingLog(true);
              }}
              onDragLeave={() => setIsDraggingLog(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingLog(false);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  void handleParseLogFile(file);
                }
              }}
            >
              <div className="stats-label-bar">
                <span className="form-label">
                  1. 导入战报码或读取 Lua.log{' '}
                  <span className="required-star">*</span>
                </span>
                <div className="stats-import-btns">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleReadClipboard()}
                    title="直接读取剪贴板中的战报码，无需手动 Ctrl+V"
                  >
                    <CopyIcon size={12} />
                    <span>读取剪贴板</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                    title="从文明 6 日志文件 Lua.log 中自动扫描并提取最新战报"
                  >
                    <UploadIcon size={12} />
                    <span>读取 Lua.log</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setLogMatches([]);
                      applyRawMatchPayload(SAMPLE_MOD_EXPORT_TEXT);
                    }}
                  >
                    <SparklesIcon size={13} />
                    <span>示例测试</span>
                  </button>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".log,.txt,.json"
                className="sr-only-honeypot"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    void handleParseLogFile(file);
                  }
                }}
              />

              <textarea
                className="form-textarea form-input-mono"
                rows={4}
                placeholder="Ctrl + V 粘贴战报码，或直接把文明 6 的 Lua.log 拖拽到此区域自动提取"
                value={rawText}
                onChange={(e) => {
                  setError(null);
                  setRawText(e.target.value);
                }}
              />

              <div className="stats-log-hint-row">
                <span>
                  日志目录：<code>{CIV6_LUA_LOG_DIR}\Lua.log</code>
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void handleCopyLogDir()}
                >
                  复制日志目录路径
                </button>
              </div>

              {logMatches.length > 1 && (
                <div className="stats-log-picker">
                  <span className="form-hint">
                    在 Lua.log 中检测到 {logMatches.length} 场战报，可切换选择：
                  </span>
                  <select
                    className="form-select"
                    value={String(selectedLogIdx)}
                    onChange={(e) => {
                      const nextIdx = Number(e.target.value);
                      const picked = logMatches[nextIdx];
                      if (picked) {
                        setSelectedLogIdx(nextIdx);
                        applyRawMatchPayload(picked.rawPayload);
                      }
                    }}
                  >
                    {logMatches.map((item, idx) => (
                      <option key={`${item.parsed.id}-${item.lineNumber}`} value={String(idx)}>
                        {idx === 0 ? '[最新] ' : ''}
                        {item.parsed.title}（{item.parsed.players.length}人 · T
                        {item.parsed.totalTurns} · 第 {item.lineNumber} 行）
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {parsedResult && !parsedResult.ok && (
                <span className="bl-openid-mini-err">{parsedResult.error}</span>
              )}
              {parsedData && (
                <div className="stats-parse-ok-banner">
                  已解析成功：<strong>{parsedData.players.length} 名玩家</strong> ·{' '}
                  <strong>T{parsedData.totalTurns}</strong> 回合 ·{' '}
                  <strong>{parsedData.turns.length}</strong> 个曲线采样点 ·{' '}
                  <strong>{parsedData.mods.length}</strong> 个社区 Mod
                  {parsedData.mapScript ? ` · 地图：${parsedData.mapScript}` : ''}
                </div>
              )}
            </div>

            {/* 步骤 2：所属群与胜负设置 */}
            <div className="form-grid">
              <div className="form-field">
                <div className="stats-label-bar">
                  <span className="form-label">
                    2. 选择所属群分馆 <span className="required-star">*</span>
                  </span>
                  {cloudReady && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setCreatingGroup((prev) => !prev)}
                    >
                      <PlusIcon size={12} />
                      <span>{creatingGroup ? '取消建群' : '新建群'}</span>
                    </button>
                  )}
                </div>
                <select
                  className="form-select"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                >
                  <option value="">
                    {groups.length === 0
                      ? '暂无群分馆，请先点右上「新建群」'
                      : '请选择本局归属的车队群'}
                  </option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}（{g.matchCount} 场）
                    </option>
                  ))}
                </select>
              </div>

              <label className="form-field">
                <span className="form-label">3. 获胜队伍（PVP GG 必填）</span>
                <select
                  className="form-select"
                  value={winningTeam}
                  onChange={(e) => setWinningTeam(e.target.value)}
                >
                  <option value="draw">平局 / 流局（无胜方）</option>
                  {teamOptions.length > 0 ? (
                    teamOptions.map(([teamNum, names]) => (
                      <option key={teamNum} value={String(teamNum)}>
                        队伍 {teamNum} 获胜（{names.slice(0, 3).join('、')}
                        {names.length > 3 ? '…' : ''}）
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="1">队伍 1 获胜</option>
                      <option value="2">队伍 2 获胜</option>
                    </>
                  )}
                </select>
              </label>
            </div>

            {/* 内联快捷建群区 */}
            {creatingGroup && (
              <div className="stats-inline-group-box">
                <div className="form-grid">
                  <input
                    type="text"
                    className="form-input"
                    placeholder="新群名称（如：主群 4v4 车队）"
                    maxLength={40}
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                  />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="简介（选填，如：晚间竞技车）"
                    maxLength={120}
                    value={newGroupDesc}
                    onChange={(e) => setNewGroupDesc(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busyGroup}
                  onClick={() => void handleCreateQuickGroup()}
                >
                  {busyGroup ? '正在创建...' : '确认新建该群分馆'}
                </button>
              </div>
            )}

            <div className="form-grid">
              <label className="form-field">
                <span className="form-label">对局标题</span>
                <input
                  type="text"
                  className="form-input"
                  maxLength={96}
                  placeholder="例如：4v4 竖向大陆 · 晚间平衡车"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>

              <label className="form-field">
                <span className="form-label">结算方式</span>
                <select
                  className="form-select"
                  value={victoryType}
                  onChange={(e) => setVictoryType(e.target.value as VictoryType)}
                >
                  {Object.entries(VICTORY_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-grid">
              <label className="form-field">
                <span className="form-label">
                  群管上传口令{' '}
                  {cloudReady && <span className="required-star">*</span>}
                </span>
                <input
                  type="password"
                  className="form-input form-input-mono"
                  placeholder="输入 Worker 配置的 STATS_UPLOAD_PASSCODE"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                />
              </label>

              <label className="form-field">
                <span className="form-label">房主 / 记录员署名（选填）</span>
                <input
                  type="text"
                  className="form-input"
                  maxLength={40}
                  placeholder="例如：蛋壳"
                  value={uploadedBy}
                  onChange={(e) => setUploadedBy(e.target.value)}
                />
              </label>
            </div>

            <label className="form-field">
              <span className="form-label">本局复盘简评（选填）</span>
              <input
                type="text"
                className="form-input"
                maxLength={300}
                placeholder="例如：T55 前排破点，后排工业碾压，T85 对面 GG"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>

          {error && (
            <div className="feedback-footer-error">
              <AlertCircleIcon size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal-footer modal-footer-between">
            <button
              type="button"
              className="btn"
              disabled={!parsedData}
              onClick={handleOfflinePreview}
              title="不写入云端数据库，直接在网页生成完整复盘图表预览"
            >
              仅本地预览复盘
            </button>

            <div className="feedback-footer-actions">
              <button type="button" className="btn" onClick={onClose}>
                取消
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || !parsedData || !cloudReady}
                title={
                  cloudReady
                    ? '上传并写入 Cloudflare D1 云数据库'
                    : '需先在 Cloudflare Worker 绑定 STATS_DB 数据库'
                }
              >
                <UploadIcon />
                <span>
                  {submitting
                    ? '正在入库...'
                    : cloudReady
                      ? '上传至云端统计'
                      : '待绑定 D1 后上传'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MatchUploadModal;
