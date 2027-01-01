import { localizeQuotaLabel } from './quota-label';

const EN: Record<string, string> = {
  'quota.window.fiveHour': '5-hour allowance',
  'quota.window.weekly': 'Weekly allowance',
  'quota.window.hours': '{count}-hour window',
  'quota.group.claudeGpt': 'Claude and GPT models',
};

const t = (key: string, params: Readonly<Record<string, string | number>> = {}) =>
  (EN[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]));

describe('localizeQuotaLabel', () => {
  it('translates both the model group and the Antigravity window', () => {
    expect(localizeQuotaLabel('Claude and GPT models · Five Hour Limit Remaining', t)).toBe(
      'Claude and GPT models · 5-hour allowance',
    );
    expect(localizeQuotaLabel('Five Hour Limit Remaining', t)).toBe('5-hour allowance');
  });

  it('keeps product names it does not know', () => {
    expect(localizeQuotaLabel('Gemini 4 Argon · Weekly Limit', t)).toBe('Gemini 4 Argon · Weekly allowance');
  });

  it('still translates the names Termexo writes in Chinese', () => {
    expect(localizeQuotaLabel('5 小时窗口', t)).toBe('5-hour window');
  });
});
