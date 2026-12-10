import { prisma } from './prisma.js';
import { daysBetweenDateKeys, getCompanyTodayKey, isValidDateKey } from './leaveDates.js';

export const ALLOWED_CURRENCIES_DEFAULT = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'];
export const MEAL_LIMIT_MODES = ['COMBINED_DAILY', 'PER_MEAL'];
export const MEAL_TYPES = ['BREAKFAST', 'LUNCH', 'DINNER', 'COMBINED'];

export function toSmallestUnitInt(value, fieldName = 'amount') {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return { error: `${fieldName} must be a valid non-negative number.` };
    }
    return { ok: true, value: Math.round(value) };
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const num = Number(value.trim());
    if (!Number.isFinite(num) || num < 0) {
      return { error: `${fieldName} must be a valid non-negative number.` };
    }
    return { ok: true, value: Math.round(num) };
  }
  return { error: `${fieldName} is required.` };
}

export function validateCategoryPayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  let code = existing?.code;
  if (!isUpdate) {
    code = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(code)) {
      return {
        error: 'Category code must be 2-32 characters (A-Z, 0-9, _), starting with A-Z.',
      };
    }
  } else if (body.code !== undefined && String(body.code).trim().toUpperCase() !== existing.code) {
    return { error: 'Category code cannot be changed after creation.' };
  }

  const name =
    body.name !== undefined ? String(body.name || '').trim() : existing?.name || '';
  if (name.length < 2 || name.length > 80) {
    return { error: 'Category name must be between 2 and 80 characters.' };
  }

  const description =
    body.description !== undefined
      ? body.description
        ? String(body.description).trim()
        : null
      : existing?.description ?? null;
  if (description && description.length > 300) {
    return { error: 'Description must be 300 characters or fewer.' };
  }

  const isMileage =
    body.isMileage !== undefined ? Boolean(body.isMileage) : existing?.isMileage ?? false;
  const requiresReceipt =
    body.requiresReceipt !== undefined
      ? Boolean(body.requiresReceipt)
      : existing?.requiresReceipt ?? true;
  const isActive =
    body.isActive !== undefined ? Boolean(body.isActive) : existing?.isActive ?? true;

  return {
    data: {
      code,
      name,
      description,
      isMileage,
      requiresReceipt,
      isActive,
    },
  };
}

export function validateExpensePolicyPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const name = String(body.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    return { error: 'Policy name must be between 2 and 80 characters.' };
  }

  const effectiveFromKey = String(body.effectiveFromKey || '').trim();
  if (!isValidDateKey(effectiveFromKey)) {
    return { error: 'effectiveFromKey must be a valid YYYY-MM-DD date.' };
  }

  const effectiveToKey =
    body.effectiveToKey === undefined || body.effectiveToKey === null || body.effectiveToKey === ''
      ? null
      : String(body.effectiveToKey).trim();
  if (effectiveToKey && !isValidDateKey(effectiveToKey)) {
    return { error: 'effectiveToKey must be a valid YYYY-MM-DD date.' };
  }
  if (effectiveToKey && effectiveToKey < effectiveFromKey) {
    return { error: 'effectiveToKey must be on or after effectiveFromKey.' };
  }

  const baseCurrency = String(body.baseCurrency || 'INR').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(baseCurrency)) {
    return { error: 'baseCurrency must be a 3-letter ISO currency code.' };
  }

  const rawAllowed = Array.isArray(body.allowedCurrencies)
    ? body.allowedCurrencies
    : [baseCurrency];
  const allowedCurrencies = Array.from(
    new Set(
      rawAllowed
        .map((c) => String(c || '').trim().toUpperCase())
        .filter((c) => /^[A-Z]{3}$/.test(c))
    )
  );
  if (!allowedCurrencies.includes(baseCurrency)) {
    allowedCurrencies.unshift(baseCurrency);
  }

  const currencyRatesJson = {};
  if (body.currencyRatesJson && typeof body.currencyRatesJson === 'object' && !Array.isArray(body.currencyRatesJson)) {
    for (const [curr, bps] of Object.entries(body.currencyRatesJson)) {
      const code = String(curr || '').trim().toUpperCase();
      const numBps = Number(bps);
      if (!/^[A-Z]{3}$/.test(code) || !Number.isInteger(numBps) || numBps <= 0) {
        return { error: `Invalid currency conversion rate (bps) for ${code}.` };
      }
      currencyRatesJson[code] = numBps;
    }
  }
  currencyRatesJson[baseCurrency] = 10000;

  const parseOptionalInt = (val, label, min = 0) => {
    if (val === undefined || val === null || val === '') return { ok: true, value: null };
    const n = Number(val);
    if (!Number.isInteger(n) || n < min) {
      return { error: `${label} must be an integer >= ${min}.` };
    }
    return { ok: true, value: n };
  };

  const mealRes = parseOptionalInt(body.dailyMealLimitPaise, 'dailyMealLimitPaise', 1);
  if (mealRes.error) return { error: mealRes.error };
  const mealLimitMode = String(body.mealLimitMode || 'COMBINED_DAILY').trim().toUpperCase();
  if (!MEAL_LIMIT_MODES.includes(mealLimitMode)) {
    return { error: `mealLimitMode must be one of: ${MEAL_LIMIT_MODES.join(', ')}.` };
  }
  const breakfastRes = parseOptionalInt(body.breakfastLimitPaise, 'breakfastLimitPaise', 1);
  if (breakfastRes.error) return { error: breakfastRes.error };
  const lunchRes = parseOptionalInt(body.lunchLimitPaise, 'lunchLimitPaise', 1);
  if (lunchRes.error) return { error: lunchRes.error };
  const dinnerRes = parseOptionalInt(body.dinnerLimitPaise, 'dinnerLimitPaise', 1);
  if (dinnerRes.error) return { error: dinnerRes.error };
  const hotelNightRes = parseOptionalInt(body.hotelPerNightLimitPaise, 'hotelPerNightLimitPaise', 1);
  if (hotelNightRes.error) return { error: hotelNightRes.error };
  const maxNightsRes = parseOptionalInt(body.maxHotelNights, 'maxHotelNights', 1);
  if (maxNightsRes.error) return { error: maxNightsRes.error };
  const localTransRes = parseOptionalInt(body.localTransportLimitPaise, 'localTransportLimitPaise', 1);
  if (localTransRes.error) return { error: localTransRes.error };
  const parkingRes = parseOptionalInt(body.parkingTollsLimitPaise, 'parkingTollsLimitPaise', 1);
  if (parkingRes.error) return { error: parkingRes.error };
  const commRes = parseOptionalInt(body.communicationLimitPaise, 'communicationLimitPaise', 1);
  if (commRes.error) return { error: commRes.error };
  const mileageRes = parseOptionalInt(body.mileageRatePaisePerKm, 'mileageRatePaisePerKm', 1);
  if (mileageRes.error) return { error: mileageRes.error };
  const receiptRes = parseOptionalInt(body.receiptThresholdPaise, 'receiptThresholdPaise', 0);
  if (receiptRes.error) return { error: receiptRes.error };
  const deadlineRes = parseOptionalInt(body.submissionDeadlineDays, 'submissionDeadlineDays', 1);
  if (deadlineRes.error) return { error: deadlineRes.error };
  const priorAppRes = parseOptionalInt(body.priorApprovalThresholdPaise, 'priorApprovalThresholdPaise', 0);
  if (priorAppRes.error) return { error: priorAppRes.error };
  const domTripRes = parseOptionalInt(body.domesticMaxTripPaise, 'domesticMaxTripPaise', 1);
  if (domTripRes.error) return { error: domTripRes.error };
  const intlTripRes = parseOptionalInt(body.internationalMaxTripPaise, 'internationalMaxTripPaise', 1);
  if (intlTripRes.error) return { error: intlTripRes.error };

  const allowedTravelClasses = Array.isArray(body.allowedTravelClasses)
    ? body.allowedTravelClasses.map((s) => String(s || '').trim()).filter(Boolean)
    : [];
  const applicableGrades = Array.isArray(body.applicableGrades)
    ? body.applicableGrades.map((s) => String(s || '').trim()).filter(Boolean)
    : [];
  const destinationTier =
    body.destinationTier === undefined || body.destinationTier === null || body.destinationTier === ''
      ? null
      : String(body.destinationTier).trim().toUpperCase();

  const categoryLimitsJson = {};
  if (body.categoryLimitsJson && typeof body.categoryLimitsJson === 'object' && !Array.isArray(body.categoryLimitsJson)) {
    for (const [catCode, limitPaise] of Object.entries(body.categoryLimitsJson)) {
      const cleanCode = String(catCode || '').trim().toUpperCase();
      const n = Number(limitPaise);
      if (!cleanCode || !Number.isInteger(n) || n < 0) {
        return { error: `Invalid category limit for ${cleanCode}.` };
      }
      categoryLimitsJson[cleanCode] = n;
    }
  }

  return {
    data: {
      name,
      effectiveFromKey,
      effectiveToKey,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      baseCurrency,
      allowedCurrencies,
      currencyRatesJson,
      allowStandaloneClaims:
        body.allowStandaloneClaims !== undefined ? Boolean(body.allowStandaloneClaims) : true,
      requireManagerApprovalForClaims:
        body.requireManagerApprovalForClaims !== undefined
          ? Boolean(body.requireManagerApprovalForClaims)
          : true,
      dailyMealLimitPaise: mealRes.value,
      mealLimitMode,
      breakfastLimitPaise: breakfastRes.value,
      lunchLimitPaise: lunchRes.value,
      dinnerLimitPaise: dinnerRes.value,
      hotelPerNightLimitPaise: hotelNightRes.value,
      maxHotelNights: maxNightsRes.value,
      localTransportLimitPaise: localTransRes.value,
      parkingTollsLimitPaise: parkingRes.value,
      communicationLimitPaise: commRes.value,
      mileageRatePaisePerKm: mileageRes.value,
      receiptThresholdPaise: receiptRes.value,
      submissionDeadlineDays: deadlineRes.value,
      priorApprovalThresholdPaise: priorAppRes.value,
      domesticMaxTripPaise: domTripRes.value,
      internationalMaxTripPaise: intlTripRes.value,
      allowedTravelClasses,
      applicableGrades,
      destinationTier,
      categoryLimitsJson,
    },
  };
}

export async function listExpenseCategories({ includeInactive = false } = {}, db = prisma) {
  const categories = await db.expenseCategory.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ code: 'asc' }],
  });
  return { status: 200, categories };
}

export async function createExpenseCategory({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateCategoryPayload(body);
  if (validated.error) return { error: validated.error, status: 400 };

  try {
    const category = await db.$transaction(async (tx) => {
      const created = await tx.expenseCategory.create({
        data: { ...validated.data, createdById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'EXPENSE_CATEGORY_CREATED',
          module: 'travel_expenses',
          targetType: 'ExpenseCategory',
          targetId: created.id,
          metadata: { code: created.code, name: created.name },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, category };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'An expense category with this code already exists.', status: 409 };
    }
    throw err;
  }
}

export async function updateExpenseCategory({ id, actorId, body, ipAddress = null }, db = prisma) {
  const existing = await db.expenseCategory.findUnique({ where: { id } });
  if (!existing) return { error: 'Expense category not found.', status: 404 };

  const validated = validateCategoryPayload(body, { isUpdate: true, existing });
  if (validated.error) return { error: validated.error, status: 400 };

  const category = await db.$transaction(async (tx) => {
    const updated = await tx.expenseCategory.update({
      where: { id },
      data: validated.data,
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'EXPENSE_CATEGORY_UPDATED',
        module: 'travel_expenses',
        targetType: 'ExpenseCategory',
        targetId: updated.id,
        metadata: { code: updated.code, isActive: updated.isActive },
        ipAddress,
      },
    });
    return updated;
  });

  return { status: 200, category };
}

export async function listExpensePolicies(db = prisma) {
  const policies = await db.expensePolicy.findMany({
    orderBy: [{ effectiveFromKey: 'desc' }, { version: 'desc' }],
  });
  return { status: 200, policies };
}

export async function createExpensePolicy({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateExpensePolicyPayload(body);
  if (validated.error) return { error: validated.error, status: 400 };

  const data = validated.data;
  const latestSameName = await db.expensePolicy.findFirst({
    where: { name: data.name },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  const nextVersion = (latestSameName?.version || 0) + 1;

  const policy = await db.$transaction(async (tx) => {
    const created = await tx.expensePolicy.create({
      data: {
        ...data,
        version: nextVersion,
        createdById: actorId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'EXPENSE_POLICY_CREATED',
        module: 'travel_expenses',
        targetType: 'ExpensePolicy',
        targetId: created.id,
        metadata: {
          name: created.name,
          version: created.version,
          effectiveFromKey: created.effectiveFromKey,
        },
        ipAddress,
      },
    });
    return created;
  });

  return { status: 201, policy };
}

export async function toggleExpensePolicyActive({ id, actorId, isActive, ipAddress = null }, db = prisma) {
  const existing = await db.expensePolicy.findUnique({ where: { id } });
  if (!existing) return { error: 'Expense policy not found.', status: 404 };

  const policy = await db.$transaction(async (tx) => {
    const updated = await tx.expensePolicy.update({
      where: { id },
      data: { isActive: Boolean(isActive) },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'EXPENSE_POLICY_UPDATED',
        module: 'travel_expenses',
        targetType: 'ExpensePolicy',
        targetId: updated.id,
        metadata: { name: updated.name, version: updated.version, isActive: updated.isActive },
        ipAddress,
      },
    });
    return updated;
  });

  return { status: 200, policy };
}

export async function resolveApplicableExpensePolicy(
  dateKey = getCompanyTodayKey(),
  db = prisma,
  { employeeGrade = null, destinationTier = null } = {}
) {
  const policies = await db.expensePolicy.findMany({
    where: {
      isActive: true,
      effectiveFromKey: { lte: dateKey },
    },
    orderBy: [{ effectiveFromKey: 'desc' }, { version: 'desc' }],
  });

  const activeWindow = policies.filter(
    (p) => !p.effectiveToKey || p.effectiveToKey >= dateKey
  );
  if (activeWindow.length === 0) return null;

  const gradeClean = employeeGrade ? String(employeeGrade).trim().toLowerCase() : null;
  const tierClean = destinationTier ? String(destinationTier).trim().toUpperCase() : null;

  const scored = activeWindow
    .filter((p) => {
      const grades = Array.isArray(p.applicableGrades) ? p.applicableGrades : [];
      const gradeOk =
        grades.length === 0 ||
        (gradeClean && grades.some((g) => String(g).trim().toLowerCase() === gradeClean));
      const tierOk = !p.destinationTier || (tierClean && p.destinationTier === tierClean);
      return gradeOk && tierOk;
    })
    .sort((a, b) => {
      const score = (p) =>
        (p.destinationTier ? 2 : 0) +
        (Array.isArray(p.applicableGrades) && p.applicableGrades.length > 0 ? 1 : 0);
      return score(b) - score(a);
    });

  return scored[0] || null;
}

export function convertAmountToBasePaise({ amountSmallestUnit, currency, policy }) {
  const curr = String(currency || policy.baseCurrency || 'INR').trim().toUpperCase();
  const allowed = Array.isArray(policy.allowedCurrencies) ? policy.allowedCurrencies : [policy.baseCurrency];
  if (!allowed.includes(curr)) {
    return { error: `Currency ${curr} is not permitted by the active expense policy.` };
  }

  if (curr === policy.baseCurrency) {
    return { ok: true, currency: curr, conversionRateBps: 10000, baseAmountPaise: amountSmallestUnit };
  }

  const rates = policy.currencyRatesJson || {};
  const bps = Number(rates[curr]);
  if (!Number.isInteger(bps) || bps <= 0) {
    return {
      error: `No currency conversion rate configured for ${curr} to ${policy.baseCurrency}.`,
    };
  }

  const baseAmountPaise = Math.round((amountSmallestUnit * bps) / 10000);
  return { ok: true, currency: curr, conversionRateBps: bps, baseAmountPaise };
}

export function evaluateExpenseItemsAgainstPolicy({
  items,
  policy,
  categoriesMap,
  todayKey = getCompanyTodayKey(),
}) {
  const evaluatedItems = [];
  const exceptionReasons = [];
  let totalOriginalAmountPaise = 0;
  let totalBaseAmountPaise = 0;
  let totalEligibleAmountPaise = 0;
  const mealDailyUsed = new Map();

  for (const item of items) {
    const category = categoriesMap.get(item.categoryId);
    if (!category || !category.isActive) {
      return { error: 'One or more selected expense categories are unavailable.' };
    }

    if (item.expenseDateKey > todayKey) {
      return { error: `Expense date ${item.expenseDateKey} cannot be in the future.` };
    }
    if (
      item.expenseDateKey < policy.effectiveFromKey ||
      (policy.effectiveToKey && item.expenseDateKey > policy.effectiveToKey)
    ) {
      return {
        error: `Expense date ${item.expenseDateKey} falls outside the applicable policy period (${policy.effectiveFromKey} to ${policy.effectiveToKey || 'present'}).`,
      };
    }

    let amountSmallestUnit = item.amountSmallestUnit;
    if (category.isMileage && item.distanceKm !== null && item.distanceKm !== undefined) {
      if (!policy.mileageRatePaisePerKm) {
        return { error: 'Mileage rate is not configured in the active expense policy.' };
      }
      if (!Number.isFinite(item.distanceKm) || item.distanceKm <= 0) {
        return { error: 'Mileage distanceKm must be a positive number.' };
      }
      amountSmallestUnit = Math.round(item.distanceKm * policy.mileageRatePaisePerKm);
    }

    if (!Number.isInteger(amountSmallestUnit) || amountSmallestUnit <= 0) {
      return { error: 'Each expense item must have a positive monetary amount.' };
    }

    const conv = convertAmountToBasePaise({
      amountSmallestUnit,
      currency: item.currency,
      policy,
    });
    if (conv.error) return { error: conv.error };

    const receiptRequiredByCat = Boolean(category.requiresReceipt);
    const receiptRequiredByThreshold =
      policy.receiptThresholdPaise !== null &&
      policy.receiptThresholdPaise !== undefined &&
      conv.baseAmountPaise > policy.receiptThresholdPaise;
    if ((receiptRequiredByCat || receiptRequiredByThreshold) && !item.receiptAssetId) {
      return {
        error: `Receipt attachment is required for ${category.name} (${item.expenseDateKey}).`,
      };
    }

    let exceedsPolicyLimit = false;
    const notes = [];
    let itemLimitPaise = null;

    if (
      policy.submissionDeadlineDays !== null &&
      policy.submissionDeadlineDays !== undefined &&
      daysBetweenDateKeys(item.expenseDateKey, todayKey) > policy.submissionDeadlineDays
    ) {
      exceedsPolicyLimit = true;
      const msg = `Expense ${item.expenseDateKey} exceeds ${policy.submissionDeadlineDays}-day submission deadline.`;
      notes.push(msg);
      exceptionReasons.push(msg);
    }

    const code = category.code;
    const isHotel = code === 'ACCOMMODATION' || code === 'HOTEL';
    const isMeal = code === 'MEALS' || code === 'MEAL' || code === 'FOOD';
    const isLocalTransport = code === 'LOCAL_TRANSPORT' || code === 'LOCAL_TRANSIT';
    const isParking = code === 'PARKING' || code === 'TOLLS' || code === 'PARKING_TOLLS';
    const isComm = code === 'COMMUNICATION' || code === 'INTERNET';

    if (isHotel) {
      const nights = item.nights !== undefined && item.nights !== null ? Number(item.nights) : 1;
      if (!Number.isInteger(nights) || nights < 1 || nights > 365) {
        return { error: 'Hotel nights must be a whole number between 1 and 365.' };
      }
      if (policy.maxHotelNights && nights > policy.maxHotelNights) {
        exceedsPolicyLimit = true;
        const msg = `Hotel stay (${nights} nights) exceeds max allowed nights (${policy.maxHotelNights}).`;
        notes.push(msg);
        exceptionReasons.push(msg);
      }
      if (policy.hotelPerNightLimitPaise) {
        const cappedNights = policy.maxHotelNights ? Math.min(nights, policy.maxHotelNights) : nights;
        itemLimitPaise = cappedNights * policy.hotelPerNightLimitPaise;
      }
    } else if (isMeal) {
      if (policy.mealLimitMode === 'PER_MEAL') {
        const mType = String(item.mealType || 'COMBINED').trim().toUpperCase();
        if (mType === 'BREAKFAST' && policy.breakfastLimitPaise) {
          itemLimitPaise = policy.breakfastLimitPaise;
        } else if (mType === 'LUNCH' && policy.lunchLimitPaise) {
          itemLimitPaise = policy.lunchLimitPaise;
        } else if (mType === 'DINNER' && policy.dinnerLimitPaise) {
          itemLimitPaise = policy.dinnerLimitPaise;
        } else if (policy.dailyMealLimitPaise) {
          itemLimitPaise = policy.dailyMealLimitPaise;
        }
      } else if (policy.dailyMealLimitPaise) {
        const usedToday = mealDailyUsed.get(item.expenseDateKey) || 0;
        const remainingToday = Math.max(0, policy.dailyMealLimitPaise - usedToday);
        itemLimitPaise = remainingToday;
        mealDailyUsed.set(item.expenseDateKey, usedToday + conv.baseAmountPaise);
      }
    } else if (isLocalTransport && policy.localTransportLimitPaise) {
      itemLimitPaise = policy.localTransportLimitPaise;
    } else if (isParking && policy.parkingTollsLimitPaise) {
      itemLimitPaise = policy.parkingTollsLimitPaise;
    } else if (isComm && policy.communicationLimitPaise) {
      itemLimitPaise = policy.communicationLimitPaise;
    }

    const catLimits = policy.categoryLimitsJson || {};
    if (typeof catLimits[code] === 'number') {
      itemLimitPaise =
        itemLimitPaise === null ? catLimits[code] : Math.min(itemLimitPaise, catLimits[code]);
    }

    let eligibleAmountPaise = conv.baseAmountPaise;
    if (itemLimitPaise !== null && conv.baseAmountPaise > itemLimitPaise) {
      eligibleAmountPaise = itemLimitPaise;
      exceedsPolicyLimit = true;
      const msg = `${category.name} (${conv.baseAmountPaise} paise) exceeds policy limit (${itemLimitPaise} paise).`;
      notes.push(msg);
      exceptionReasons.push(msg);
    }

    totalOriginalAmountPaise += amountSmallestUnit;
    totalBaseAmountPaise += conv.baseAmountPaise;
    totalEligibleAmountPaise += eligibleAmountPaise;

    evaluatedItems.push({
      ...item,
      amountSmallestUnit,
      currency: conv.currency,
      conversionRateBps: conv.conversionRateBps,
      baseAmountPaise: conv.baseAmountPaise,
      policyLimitPaise: itemLimitPaise,
      eligibleAmountPaise,
      exceedsPolicyLimit,
      policyViolationNote: notes.length ? notes.join(' ') : null,
    });
  }

  return {
    ok: true,
    evaluatedItems,
    totalOriginalAmountPaise,
    totalBaseAmountPaise,
    totalEligibleAmountPaise,
    overLimitTotalPaise: Math.max(0, totalBaseAmountPaise - totalEligibleAmountPaise),
    hasPolicyException: exceptionReasons.length > 0,
    exceptionReasons: Array.from(new Set(exceptionReasons)),
  };
}
