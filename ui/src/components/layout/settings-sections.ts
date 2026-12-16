import { Activity, Brain, Library, Settings, Wrench } from 'lucide-react';

export type SettingsSection = 'general' | 'knowledge' | 'memory' | 'tools' | 'activity';

export const SETTINGS_SECTIONS: { id: SettingsSection; label: string; Icon: typeof Settings }[] = [
  { id: 'general', label: 'General', Icon: Settings },
  { id: 'knowledge', label: 'Knowledge', Icon: Library },
  { id: 'memory', label: 'Memory', Icon: Brain },
  { id: 'tools', label: 'Tools', Icon: Wrench },
  { id: 'activity', label: 'Activity', Icon: Activity },
];
