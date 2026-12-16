import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  RoomCheckInputPlayer,
  SteamInspectEngineMode,
  SteamLiveProfile,
} from '../types/blacklist';
import { getConfiguredFeedbackEndpoint } from '../utils/feedback-format';

const INSPECT_TIMEOUT_MS = 10_000;

/**
 * 从现有 VITE_FEEDBACK_ENDPOINT 自动推导 Steam 实时侦察接口地址
 * NOTE: 无需额外配置新前端环境变量，只要 Worker 已更新部署即自动解锁 /api/steam-inspect。
 */
function getSteamInspectEndpoint(): string | null {
  const feedbackEndpoint = getConfiguredFeedbackEndpoint();
  if (!feedbackEndpoint) {
    return null;
  }
  try {
    const parsed = new URL(feedbackEndpoint);
    return `${parsed.origin}/api/steam-inspect`;
  } catch {
    return null;
  }
}

/**
 * 实时侦察全房 SteamID64 真身档案（防 LAN 套皮核心 Hook）
 */
export function useSteamInspect(
  players: readonly RoomCheckInputPlayer[],
  enabled: boolean
) {
  const [profilesById, setProfilesById] = useState<
    Record<string, SteamLiveProfile>
  >({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [engineMode, setEngineMode] = useState<SteamInspectEngineMode | null>(
    null
  );
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);
  const endpoint = useMemo(() => getSteamInspectEndpoint(), []);

  const steamIds = useMemo(() => {
    const unique = new Set<string>();
    for (const player of players) {
      if (
        player.idStatus === 'valid' &&
        player.platform === 'steam' &&
        /^\d{17}$/.test(player.networkId)
      ) {
        unique.add(player.networkId);
      }
    }
    return Array.from(unique).slice(0, 16);
  }, [players]);

  const idsSignature = steamIds.join(',');

  const runInspect = useCallback(
    async (idsToQuery: string[]) => {
      if (!enabled || idsToQuery.length === 0) {
        setLoading(false);
        setError(null);
        return;
      }

      if (!endpoint) {
        setLoading(false);
        setError(
          '当前站点未配置 Cloudflare Worker 地址，暂仅启用本地结构侦察（撞号 / 空 ID / 模拟器特征）。'
        );
        return;
      }

      const reqSeq = ++reqSeqRef.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      let timedOut = false;
      const timer = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, INSPECT_TIMEOUT_MS);

      setLoading(true);
      setError(null);

      try {
        const resp = await fetch(
          `${endpoint}?ids=${encodeURIComponent(idsToQuery.join(','))}`,
          {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          }
        );

        if (reqSeq !== reqSeqRef.current) {
          return;
        }

        if (resp.status === 404) {
          setError(
            'Cloudflare Worker 尚未更新至带 /api/steam-inspect 的最新版本，请将 worker/src/index.js 重新部署后即可解锁 Steam 真身自动侦察。'
          );
          return;
        }

        const payload = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          mode?: SteamInspectEngineMode;
          checkedAt?: string;
          profiles?: Record<string, SteamLiveProfile>;
          error?: string;
        } | null;

        if (!resp.ok || !payload?.ok || !payload.profiles) {
          setError(
            payload?.error ||
              `Steam 真身侦察服务暂不可用（HTTP ${resp.status}），不影响本地黑名单与撞号检测。`
          );
          return;
        }

        setProfilesById((prev) => ({ ...prev, ...payload.profiles }));
        setEngineMode(payload.mode ?? 'public-xml');
        setCheckedAt(payload.checkedAt ?? new Date().toISOString());
      } catch (err) {
        if (reqSeq !== reqSeqRef.current) {
          return;
        }
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (!timedOut) {
            return;
          }
          setError(
            'Steam 实时真身侦察超时（网络偶发波动），可点击「重新侦察」重试，当前已完成本地黑名单与撞号核验。'
          );
        } else {
          setError(
            '暂无法连接 Steam 实时侦察代理服务，请点击「Steam 主页」人工核对，当前已完成本地黑名单与撞号核验。'
          );
        }
      } finally {
        window.clearTimeout(timer);
        if (reqSeq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [enabled, endpoint]
  );

  // 房间有效 SteamID 列表变化时自动触发一次侦察
  useEffect(() => {
    if (!enabled || !idsSignature) {
      setLoading(false);
      setError(null);
      return;
    }
    void runInspect(idsSignature.split(','));
  }, [enabled, idsSignature, runInspect]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const refreshInspect = useCallback(() => {
    if (steamIds.length > 0) {
      void runInspect(steamIds);
    }
  }, [runInspect, steamIds]);

  return {
    profilesById,
    loading,
    error,
    engineMode,
    checkedAt,
    hasEndpoint: Boolean(endpoint),
    steamIdCount: steamIds.length,
    refreshInspect,
  };
}
