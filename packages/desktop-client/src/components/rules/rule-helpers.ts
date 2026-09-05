import type {
  NewRuleEntity,
  RuleConditionEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

/**
 * A category rule created from a transaction needs something to match on
 * (a payee) and something to set (a category). Without both, the rule
 * would match on an empty payee or clear the category of every matching
 * transaction, so callers must not offer to create one.
 */
export function canCreateCategoryRuleFromTransaction(
  transaction: TransactionEntity | null | undefined,
): boolean {
  return Boolean(
    transaction &&
      (transaction.imported_payee || transaction.payee) &&
      transaction.category,
  );
}

export function createCategoryRuleFromTransaction(
  transaction: TransactionEntity,
  options: { includeAmount?: boolean } = {},
): NewRuleEntity | null {
  if (!canCreateCategoryRuleFromTransaction(transaction)) {
    return null;
  }

  const conditions: RuleConditionEntity[] = [];

  if (transaction.imported_payee) {
    conditions.push({
      field: 'imported_payee',
      op: 'is',
      value: transaction.imported_payee,
      type: 'string',
    });
  } else if (transaction.payee) {
    conditions.push({
      field: 'payee',
      op: 'is',
      value: transaction.payee,
      type: 'id',
    });
  }

  if (options.includeAmount && transaction.amount != null) {
    conditions.push({
      field: 'amount',
      op: 'isapprox',
      value: transaction.amount,
      type: 'number',
    });
  }

  return {
    stage: null,
    conditionsOp: 'and',
    conditions,
    actions: [
      {
        op: 'set',
        field: 'category',
        value: transaction.category,
        type: 'id',
      },
    ],
  };
}
