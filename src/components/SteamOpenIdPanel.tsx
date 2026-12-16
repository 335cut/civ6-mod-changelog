import React, { useEffect, useState } from 'react';
import { getSteamProfileUrl } from '../utils/blacklist-utils';
import { copyTextToClipboard } from '../utils/export-formats';
import {
  buildOpenIdProofShareUrl,
  buildWorkerOpenIdStartUrl,
  extractProofFromText,
  formatShortLocalTime,
  generateChallengeCode,
  getOpenIdWorkerOrigin,
  getRemainingMinutes,
  verifyProofWithWorker,
  type OpenIdChallengeInvite,
  type OpenIdProofVerifyResponse,
} from '../utils/steam-openid';
import {
  AlertCircleIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  ExternalLinkIcon,
  LockIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SteamIcon,
} from './Icons';

interface SteamOpenIdPanelProps {
  /** 从 URL 带入的房主点名自证邀请 */
  pendingInvite: OpenIdChallengeInvite | null;
  /** 从 URL 带入的待核验防伪凭证 */
  initialProof: string | null;
  /** 从 URL 回调带入的错误提示 */
  callbackError: string | null;
  onClearOpenIdState: () => void;
  onNotify: (message: string) => void;
}

/**
 * Steam 官方 OpenID 2.0 身份自证与防伪回执核验工作区
 * NOTE: 即使对方 Steam 开了隐身、资料全私密、或在游戏设置里修改了「本地网络玩家名称」，
 * 只要通过 Valve 官方 OpenID 验签即可 100% 证明其拥有该 SteamID 账号权限，彻底打破局域网套皮伪装。
 */
export const SteamOpenIdPanel: React.FC<SteamOpenIdPanelProps> = ({
  pendingInvite,
  initialProof,
  callbackError,
  onClearOpenIdState,
  onNotify,
}) => {
  const [activeProof, setActiveProof] = useState<string | null>(initialProof);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] =
    useState<OpenIdProofVerifyResponse | null>(null);
  const [manualProofInput, setManualProofInput] = useState('');
  const [manualInputError, setManualInputError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const workerReady = Boolean(getOpenIdWorkerOrigin());

  useEffect(() => {
    setActiveProof(initialProof);
  }, [initialProof]);

  // 存在待核验防伪凭证时自动向 Worker 服务端执行 HMAC-SHA256 验签
  useEffect(() => {
    if (!activeProof) {
      setVerifyResult(null);
      setVerifyLoading(false);
      return;
    }

    const controller = new AbortController();
    setVerifyLoading(true);
    setVerifyResult(null);

    void verifyProofWithWorker(activeProof, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setVerifyResult(res);
        }
      })
      .catch(() => {
        // 组件卸载或切换凭证导致的 Abort 静默忽略
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setVerifyLoading(false);
        }
      });

    return () => controller.abort();
  }, [activeProof]);

  const handleStartSteamOpenId = (invite?: OpenIdChallengeInvite | null) => {
    const startUrl = buildWorkerOpenIdStartUrl(
      invite
        ? {
            expectedSteamId: invite.expectedSteamId,
            challenge: invite.challenge,
            lobbyName: invite.lobbyName,
          }
        : {
            challenge: generateChallengeCode(),
          }
    );

    if (!startUrl) {
      onNotify('当前站点未配置 Cloudflare Worker 地址，无法发起 Steam 官方登录');
      return;
    }

    window.location.assign(startUrl);
  };

  const handleVerifyManualProof = (event: React.FormEvent) => {
    event.preventDefault();
    setManualInputError(null);
    const extracted = extractProofFromText(manualProofInput);
    if (!extracted) {
      setManualInputError(
        '未识别到有效的防伪回执链接或凭证码，请完整粘贴对方发来的自证链接。'
      );
      return;
    }
    setActiveProof(extracted);
  };

  const handleCopy = async (text: string, key: string, message: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      onNotify(message);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } else {
      onNotify('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const proofData = verifyResult?.data ?? null;
  const proofTone =
    verifyLoading
      ? 'is-loading'
      : verifyResult?.valid && proofData?.matched
        ? 'is-pass'
        : verifyResult?.expired
          ? 'is-expired'
          : 'is-fail';

  return (
    <div className="bl-panel-card bl-openid-card">
      <div className="bl-panel-head">
        <div>
          <h2 className="bl-panel-title">
            <LockIcon size={16} />
            <span>Steam 官方 OpenID 身份自证（专克隐身 / 本地改名套皮）</span>
          </h2>
          <p className="bl-panel-sub">
            走 Valve 官方 OpenID 2.0 登录验签：<strong>无需取消隐身、无需修改游戏本地名、本站不接触密码</strong>。套皮者没有真主账号密码，绝对无法伪造防伪绿卡。
          </p>
        </div>

        {(pendingInvite || activeProof || callbackError) && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setActiveProof(null);
              setVerifyResult(null);
              setManualProofInput('');
              onClearOpenIdState();
            }}
          >
            <CloseIcon size={14} />
            <span>收起当前验真状态</span>
          </button>
        )}
      </div>

      {/* 回调错误提示 */}
      {callbackError && (
        <div className="bl-inline-error">
          <AlertCircleIcon size={15} />
          <span>{callbackError}</span>
        </div>
      )}

      {/* 状态 1：点名自证邀请横幅（玩家点开房主发来的验真链接时置顶展示） */}
      {pendingInvite && (
        <div className="bl-openid-invite-box">
          <div className="bl-openid-invite-info">
            <span className="bl-status-pill is-low">房主点名自证邀请</span>
            <h3 className="bl-openid-invite-title">
              请验证你确实持有 Steam 账号{' '}
              <code>{pendingInvite.expectedSteamId}</code>
            </h3>
            <p className="bl-openid-invite-meta">
              挑战码：<code>{pendingInvite.challenge}</code>
              {pendingInvite.lobbyName && (
                <>
                  {' · '}房间显示名：<strong>{pendingInvite.lobbyName}</strong>
                </>
              )}
              {' · '}点击下方按钮前往 Valve 官方登录确认后，会自动生成带数字签名的防伪回执发回房主。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-steam-openid"
            disabled={!workerReady}
            onClick={() => handleStartSteamOpenId(pendingInvite)}
          >
            <SteamIcon size={16} />
            <span>前往 Steam 官方登录验真</span>
          </button>
        </div>
      )}

      {/* 状态 2：防伪自证回执服务端验签结果卡 */}
      {activeProof && (
        <div className={`bl-openid-proof-card ${proofTone}`}>
          {verifyLoading ? (
            <div className="bl-openid-loading">
              正在向服务端核验 Valve OpenID 防伪签名...
            </div>
          ) : verifyResult?.valid && proofData ? (
            proofData.matched ? (
              <div className="bl-openid-proof-body">
                <div className="bl-openid-proof-head">
                  <div className="bl-openid-proof-status">
                    {proofData.steamAvatarUrl ? (
                      <img
                        src={proofData.steamAvatarUrl}
                        alt={proofData.steamPersonaName || proofData.verifiedSteamId}
                        className="bl-steam-avatar"
                      />
                    ) : (
                      <span className="bl-report-icon is-clean">
                        <ShieldCheckIcon size={20} />
                      </span>
                    )}
                    <div>
                      <div className="bl-openid-badge-row">
                        <span className="bl-status-pill is-clean">
                          Valve 官方 OpenID 验真通过
                        </span>
                        <span className="bl-status-pill is-clean">
                          HMAC 防伪签名有效
                        </span>
                        {proofData.challenge && (
                          <code className="bl-slot-chip">
                            挑战码：{proofData.challenge}
                          </code>
                        )}
                      </div>
                      <h3 className="bl-openid-proof-title">
                        已密码学实锤账号本人：
                        {proofData.steamPersonaName
                          ? `${proofData.steamPersonaName} `
                          : ''}
                        <code>{proofData.verifiedSteamId}</code>
                      </h3>
                      <p className="bl-openid-proof-sub">
                        {proofData.lobbyName && (
                          <>房间显示名：{proofData.lobbyName} · </>
                        )}
                        核验时间：{formatShortLocalTime(proofData.issuedAt)} · 剩余有效约{' '}
                        <strong>
                          {getRemainingMinutes(proofData.expiresAt)} 分钟
                        </strong>
                        {getSteamProfileUrl(proofData.verifiedSteamId, 'steam') && (
                          <>
                            {' · '}
                            <a
                              href={
                                getSteamProfileUrl(
                                  proofData.verifiedSteamId,
                                  'steam'
                                )!
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bl-steam-link"
                            >
                              <span>Steam 主页</span>
                              <ExternalLinkIcon size={12} />
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="bl-openid-proof-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        void handleCopy(
                          `【Steam 官方 OpenID 自证通过｜${proofData.challenge ?? '实时打卡'}】账号 ${proofData.verifiedSteamId}（${
                            proofData.steamPersonaName || 'Steam 玩家'
                          }）已通过 Valve 官方验签，点击可核验防伪凭证：${buildOpenIdProofShareUrl(
                            activeProof
                          )}`,
                          'proof-share',
                          '已复制防伪自证回执链接，直接发回群里/房主即可 1 秒验伪'
                        )
                      }
                    >
                      {copiedKey === 'proof-share' ? (
                        <CheckIcon />
                      ) : (
                        <CopyIcon />
                      )}
                      <span>
                        {copiedKey === 'proof-share'
                          ? '已复制回执链接'
                          : '复制防伪回执发房主'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bl-openid-proof-body">
                <div className="bl-openid-proof-head">
                  <div className="bl-openid-proof-status">
                    <span className="bl-report-icon is-high">
                      <ShieldAlertIcon size={20} />
                    </span>
                    <div>
                      <div className="bl-openid-badge-row">
                        <span className="bl-status-pill is-high">
                          实锤套皮 · 账号不符
                        </span>
                        {proofData.challenge && (
                          <code className="bl-slot-chip">
                            挑战码：{proofData.challenge}
                          </code>
                        )}
                      </div>
                      <h3 className="bl-openid-proof-title">
                        实际登录的 Steam 账号与房间声称 ID 不一致！
                      </h3>
                      <p className="bl-openid-proof-sub">
                        房间声称 ID：<code>{proofData.expectedSteamId}</code>
                        {' ≠ '}实际登录 ID：
                        <code>{proofData.verifiedSteamId}</code>
                        {proofData.steamPersonaName && (
                          <>（{proofData.steamPersonaName}）</>
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )
          ) : (
            <div className="bl-openid-proof-body">
              <div className="bl-openid-proof-status">
                <span
                  className={`bl-report-icon ${
                    verifyResult?.expired ? 'is-medium' : 'is-high'
                  }`}
                >
                  <ShieldAlertIcon size={20} />
                </span>
                <div>
                  <h3 className="bl-openid-proof-title">
                    {verifyResult?.expired
                      ? '自证凭证已过期（超过 30 分钟有效期）'
                      : '防伪凭证核验未通过'}
                  </h3>
                  <p className="bl-openid-proof-sub">
                    {verifyResult?.error || '凭证签名无效或已被人为篡改，请勿采信。'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 常态双栏：自助登录打卡 + 房主粘贴回执核验 */}
      <div className="bl-openid-grid">
        <div className="bl-openid-subbox">
          <div className="bl-openid-subbox-title">玩家自助 1 秒自证</div>
          <p className="bl-openid-subbox-desc">
            如果你在局域网开了隐身或改了「本地网络玩家名称」，直接点此按钮通过 Steam 官方登录生成 30 分钟防伪绿卡发给房主。
          </p>
          <button
            type="button"
            className="btn btn-steam-openid btn-sm"
            disabled={!workerReady}
            onClick={() => handleStartSteamOpenId(null)}
            title={
              workerReady
                ? '跳转 Valve 官方 OpenID 登录页完成身份验真'
                : '需配置 Cloudflare Worker 地址后启用'
            }
          >
            <SteamIcon size={15} />
            <span>通过 Steam 官方登录自证</span>
          </button>
        </div>

        <form
          onSubmit={handleVerifyManualProof}
          className="bl-openid-subbox bl-openid-verify-form"
        >
          <div className="bl-openid-subbox-title">房主核验他人防伪回执</div>
          <p className="bl-openid-subbox-desc">
            把对方发来的自证回执链接或防伪码粘贴到下方，由服务端核验防伪签名（改 1 个字符即报伪造）。
          </p>
          <div className="bl-openid-input-row">
            <input
              type="text"
              className="form-input form-input-mono"
              placeholder="粘贴 https://maoka.top/?tab=blacklist&proof=... 或防伪码"
              value={manualProofInput}
              onChange={(e) => {
                setManualInputError(null);
                setManualProofInput(e.target.value);
              }}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              核验真伪
            </button>
          </div>
          {manualInputError && (
            <span className="bl-openid-mini-err">{manualInputError}</span>
          )}
        </form>
      </div>
    </div>
  );
};

export default SteamOpenIdPanel;
