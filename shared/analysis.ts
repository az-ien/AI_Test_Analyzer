export const categories = [
  'locator',
  'assertion',
  'timeout',
  'application',
  'api',
  'network',
  'flaky',
  'environment',
  'unknown',
] as const;
export type Category = (typeof categories)[number];

export const defectTypes = ['automation', 'application', 'environment', 'insufficient'] as const;
export type DefectType = (typeof defectTypes)[number];

export const analysisModes = ['mock', 'openai'] as const;
export type AnalysisMode = (typeof analysisModes)[number];

export interface AnalysisStatus {
  mode: AnalysisMode;
  requested: AnalysisMode;
  model: string;
  artifactsSent: false;
  warning?: string;
}

export interface Analysis {
  testId: number;
  category: Category;
  defectType: DefectType;
  explanation: string;
  rootCause: string;
  evidence: string[];
  steps: string[];
  suggestedFix: string | null;
  confidence: number;
  alternatives: string[];
  mode: AnalysisMode;
  model: string;
  fallback?: boolean;
  warning?: string;
}

export const categoryLabels: Record<Category, string> = {
  locator: 'Locator failure',
  assertion: 'Assertion failure',
  timeout: 'Timeout failure',
  application: 'Application error',
  api: 'API failure',
  network: 'Network error',
  flaky: 'Flaky test',
  environment: 'Environment or configuration',
  unknown: 'Unknown failure',
};

export const defectLabels: Record<DefectType, string> = {
  automation: 'Automation defect',
  application: 'Application defect',
  environment: 'Environment problem',
  insufficient: 'Insufficient evidence',
};
