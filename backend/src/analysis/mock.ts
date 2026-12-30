import type { Analysis, Category } from '../../../shared/analysis.js';
import { categoryLabels } from '../../../shared/analysis.js';
import type { EvidencePack } from './evidence.js';
import { diagnosisSchema, type Diagnosis } from './schema.js';

function clip(value: string, limit: number) {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function firstError(pack: EvidencePack) {
  return pack.attempts.map((attempt) => attempt.error).find(Boolean) ?? '';
}

function explanation(pack: EvidencePack, category: Category) {
  const error = firstError(pack);
  const label = categoryLabels[category];
  const article = /^[aeiou]/i.test(label) ? 'an' : 'a';
  if (!error) {
    return `The ${pack.status} test "${pack.title}" has no recorded error text, so this ${label.toLowerCase()} classification is only a starting point.`;
  }
  return `The ${pack.status} test "${pack.title}" matches ${article} ${label}. The recorded failure is: ${clip(error, 280)}`;
}

function rootCause(pack: EvidencePack, category: Category) {
  const error = firstError(pack);
  switch (category) {
    case 'locator':
      return 'The test could not find the expected element. The accessible name, role or page state may have changed, or the locator may be too strict.';
    case 'assertion':
      return 'The application produced a value that does not match the assertion. This can be a product change or an outdated expected value.';
    case 'timeout':
      return 'The test waited for a condition that never completed. The page, request or application response may be missing or slower than the timeout.';
    case 'api':
      return 'An API call returned a status or body that the test did not expect. The service, fixture data or assertion may be at fault.';
    case 'network':
      return 'The browser or test process could not complete a network request. Check host availability, DNS and local connectivity before changing the test.';
    case 'environment':
      return 'The failure points to the runtime, browser install or configuration rather than a product assertion.';
    case 'application':
      return 'The application raised an error or server failure while the test was running.';
    case 'flaky':
      return 'The same test failed and later passed. Timing, shared state or an unstable locator is more likely than a permanent product change.';
    default:
      return error
        ? 'The recorded error does not match a known pattern, so the root cause is not established from this report alone.'
        : 'There is not enough recorded evidence to name a probable root cause.';
  }
}

function steps(category: Category) {
  const common = [
    'Reproduce the same test locally and compare the latest attempt with the first failure.',
    'Read the error, stack and any attached log before changing the assertion or locator.',
  ];
  const extra: Record<Category, string> = {
    locator: 'Open the page and confirm whether the expected role and accessible name still exist.',
    assertion: 'Compare the expected and received values with the current product requirement.',
    timeout: 'Check whether the waited request, navigation or element ever starts, not only whether the timeout is long enough.',
    api: 'Inspect the request URL, status and response body from the same run.',
    network: 'Confirm the target host is reachable from the machine that ran the test.',
    environment: 'Verify browser installation, ports, environment variables and test configuration.',
    application: 'Look for a matching application or server error at the same timestamp.',
    flaky: 'Run the test several times and note whether the failure depends on order, timing or leftover state.',
    unknown: 'Collect a screenshot, trace or execution log if those artifacts were not uploaded.',
  };
  return [...common, extra[category]];
}

function suggestedFix(pack: EvidencePack, category: Category): string | null {
  if (category === 'unknown' || pack.classification.defectType === 'insufficient') return null;
  if (category === 'locator') {
    return `// Confirm the current accessible name before changing the locator.\nawait expect(page.getByRole('button', { name: 'Visible name' })).toBeVisible();`;
  }
  if (category === 'assertion') {
    return `// Update the expected value only after confirming the product requirement.\nawait expect(locator).toHaveCount(receivedCount);`;
  }
  if (category === 'timeout') {
    return `// First confirm the request or element appears. Increase the timeout only if the condition is valid but slow.\nawait page.waitForResponse((response) => response.url().includes('/api/'), { timeout: 10_000 });`;
  }
  if (category === 'api') {
    return `// Keep the expected status. Investigate the service if it still returns the received code.\nexpect(response.status(), await response.text()).toBe(201);`;
  }
  if (category === 'flaky') {
    return `// Wait for the stable condition instead of a fixed delay.\nawait expect(page.getByRole('heading', { name: 'Ready' })).toBeVisible();`;
  }
  return null;
}

function alternatives(category: Category) {
  const options: Record<Category, string[]> = {
    locator: ['The page never reached the expected state.', 'A duplicate hidden element is matching first.'],
    assertion: ['The fixture data changed.', 'The test expectation is out of date.'],
    timeout: ['The application is slow rather than broken.', 'The waited request was never issued.'],
    api: ['The test is calling the wrong environment.', 'Authentication or fixture setup failed before the request.'],
    network: ['A proxy or firewall blocked the request.', 'The application server was not started.'],
    environment: ['The wrong browser or project configuration was used.', 'A required service port was already taken.'],
    application: ['A test fixture sent invalid data.', 'A downstream dependency failed.'],
    flaky: ['The test depends on leftover data from another case.', 'An animation or delayed render is racing the assertion.'],
    unknown: ['The report omitted the error details.', 'The failure comes from setup outside the test body.'],
  };
  return options[category];
}

export function mockDiagnose(pack: EvidencePack): Diagnosis {
  const { category, defectType, confidence, signals } = pack.classification;
  const error = firstError(pack);
  const evidence = [
    ...signals,
    error ? clip(error, 220) : 'No error message was included in the report.',
    pack.attempts.length > 1 ? `${pack.attempts.length} unsuccessful attempts were recorded.` : 'One unsuccessful attempt was recorded.',
  ].slice(0, 8);
  return diagnosisSchema.parse({
    category,
    defectType,
    explanation: explanation(pack, category),
    rootCause: rootCause(pack, category),
    evidence,
    steps: steps(category),
    suggestedFix: suggestedFix(pack, category),
    confidence,
    alternatives: alternatives(category),
  });
}

export function toAnalysis(
  pack: EvidencePack,
  diagnosis: Diagnosis,
  mode: Analysis['mode'],
  model: string,
  extra: Pick<Analysis, 'fallback' | 'warning'> = {},
): Analysis {
  return {
    testId: pack.testId,
    ...diagnosis,
    confidence: Math.round(diagnosis.confidence),
    mode,
    model,
    ...extra,
  };
}
