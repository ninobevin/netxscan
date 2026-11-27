// Pure device-type rule matching. No runtime imports for direct unit testing.

export type TtlClass = 'windows' | 'unix' | 'network';
export type RuleConfidence = 'high' | 'medium' | 'low';

export type DeviceRuleInput = {
  id: number;
  priority: number;
  vendorRegex: string;
  hostnameRegex: string;
  ttlClass: TtlClass | null;
  categoryId: number;
  confidence: RuleConfidence;
};

export type DeviceSignals = {
  vendor: string | null;
  hostname: string | null;
  ttl: number | null;
};

export type DeviceSuggestion = {
  categoryId: number;
  confidence: RuleConfidence;
  reason: string;
};

const CONFIDENCE_RANK: Record<RuleConfidence, number> = { high: 3, medium: 2, low: 1 };

export function ttlClassOf(ttl: number | null): TtlClass | null {
  if (ttl === null || !Number.isFinite(ttl) || ttl <= 0) {
    return null;
  }
  if (ttl > 128) {
    return 'network';
  }
  if (ttl > 64) {
    return 'windows';
  }
  return 'unix';
}

/** Returns an error message, or null when the pattern is a valid case-insensitive regex. */
export function validateRegex(pattern: string): string | null {
  if (!pattern) {
    return null;
  }
  try {
    new RegExp(pattern, 'i');
    return null;
  } catch {
    return 'Invalid pattern.';
  }
}

function matches(pattern: string, value: string | null): boolean {
  if (!value) {
    return false;
  }
  try {
    return new RegExp(pattern, 'i').test(value);
  } catch {
    return false;
  }
}

export function suggestDeviceType(
  rules: DeviceRuleInput[],
  signals: DeviceSignals,
): DeviceSuggestion | null {
  const ttlClass = ttlClassOf(signals.ttl);
  let best: { rule: DeviceRuleInput; reasons: string[] } | null = null;

  for (const rule of rules) {
    const reasons: string[] = [];
    let conditions = 0;
    if (rule.vendorRegex) {
      conditions += 1;
      if (!matches(rule.vendorRegex, signals.vendor)) {
        continue;
      }
      reasons.push(`vendor ${signals.vendor}`);
    }
    if (rule.hostnameRegex) {
      conditions += 1;
      if (!matches(rule.hostnameRegex, signals.hostname)) {
        continue;
      }
      reasons.push(`hostname ${signals.hostname}`);
    }
    if (rule.ttlClass) {
      conditions += 1;
      if (rule.ttlClass !== ttlClass) {
        continue;
      }
      reasons.push(`TTL ${signals.ttl}`);
    }
    if (conditions === 0) {
      continue;
    }
    if (
      !best ||
      rule.priority > best.rule.priority ||
      (rule.priority === best.rule.priority &&
        CONFIDENCE_RANK[rule.confidence] > CONFIDENCE_RANK[best.rule.confidence])
    ) {
      best = { rule, reasons };
    }
  }

  if (!best) {
    return null;
  }
  return {
    categoryId: best.rule.categoryId,
    confidence: best.rule.confidence,
    reason: best.reasons.join(', '),
  };
}
