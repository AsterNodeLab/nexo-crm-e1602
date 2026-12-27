import { useCallback, useEffect, useState } from 'react';
import {
  loadSettings,
  saveSettings,
  type ChannelId,
  type ChannelConfig,
  type AgentConfig,
  type AgentProviderId,
  type IntegrationsSettings,
} from './settings';

/**
 * Estado compartido de integraciones. Cada módulo (Canales, Agentes,
 * Chatbot) consume este hook: leer `settings` y mutar con los helpers.
 * Persiste automáticamente en localStorage.
 */
export function useIntegrationsSettings() {
  const [settings, setSettings] = useState<IntegrationsSettings>(() => loadSettings());

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const update = useCallback((patch: Partial<IntegrationsSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateChannel = useCallback((id: ChannelId, patch: Partial<ChannelConfig>) => {
    setSettings((prev) => ({
      ...prev,
      channels: {
        ...prev.channels,
        [id]: { ...prev.channels[id], ...patch },
      },
    }));
  }, []);

  const updateAgent = useCallback((id: AgentProviderId, patch: Partial<AgentConfig>) => {
    setSettings((prev) => ({
      ...prev,
      agents: {
        ...prev.agents,
        [id]: { ...prev.agents[id], ...patch },
      },
    }));
  }, []);

  return { settings, setSettings, update, updateChannel, updateAgent };
}

export type IntegrationsSettingsApi = ReturnType<typeof useIntegrationsSettings>;
