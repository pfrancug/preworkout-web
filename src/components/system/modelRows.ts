import type { ModelRow } from './types';
import type { ISystemStatus } from '@lib/api';
import type { TFunction } from 'i18next';

const tag = (name: string) => (name.includes(':') ? name : `${name}:latest`);

/** Every model the app knows about, with its role and state. */
export const modelRows = (s: ISystemStatus, t: TFunction): ModelRow[] => {
  const { xai, local } = s.status;
  const loaded = new Map(local.loaded.map((m) => [tag(m.name), m]));
  const installed = new Set(local.installed.map(tag));
  const rows: ModelRow[] = [];

  const localRow = (name: string, role: string): ModelRow => {
    const active =
      s.provider === 'local' &&
      local.activeModel !== null &&
      tag(local.activeModel) === tag(name);
    const mem = loaded.get(tag(name));
    const roles = [role, ...(active ? [t('system.models.roles.active')] : [])];
    if (!local.reachable) {
      return {
        name,
        roles,
        tone: 'error',
        detail: t('chat.errors.ollama_unreachable'),
      };
    }
    if (!installed.has(tag(name))) {
      return {
        name,
        roles,
        tone: 'error',
        detail: t('chat.errors.ollama_model_missing', { model: name }),
      };
    }
    if (mem) {
      return {
        name,
        roles,
        tone: active ? 'ok' : 'idle',
        detail: t('system.models.inMemory', {
          gpu: mem.gpuPct ?? '?',
          vram: mem.vramMb ?? '?',
        }),
      };
    }

    return {
      name,
      roles,
      tone: active ? 'warn' : 'idle',
      detail: active
        ? t('system.models.loadsOnUse')
        : t('system.models.pulled'),
    };
  };

  rows.push(localRow(s.config.ollamaModel, t('system.models.roles.main')));
  if (s.config.ollamaFallbackModel) {
    rows.push(
      localRow(s.config.ollamaFallbackModel, t('system.models.roles.fallback')),
    );
  }
  rows.push({
    name: xai.model,
    roles: [
      t('chat.provider.xai'),
      ...(s.provider === 'xai' ? [t('system.models.roles.active')] : []),
    ],
    tone: xai.available ? (s.provider === 'xai' ? 'ok' : 'idle') : 'error',
    detail: xai.available
      ? t('system.models.keySet')
      : t('chat.errors.xai_key_missing'),
  });
  const known = new Set(rows.map((r) => tag(r.name)));
  for (const name of local.installed) {
    if (!known.has(tag(name))) {
      rows.push({
        name,
        roles: [t('system.models.roles.installed')],
        tone: 'idle',
        detail: loaded.has(tag(name))
          ? t('system.models.inMemory', {
              gpu: loaded.get(tag(name))?.gpuPct ?? '?',
              vram: loaded.get(tag(name))?.vramMb ?? '?',
            })
          : t('system.models.notUsed'),
      });
    }
  }

  return rows;
};
