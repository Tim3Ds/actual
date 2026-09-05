import { useEffect, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import type { TransactionRuleStatus } from '@actual-app/core/server/transactions/transaction-rules';
import type {
  RuleEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { createCategoryRuleFromTransaction } from '#components/rules/rule-helpers';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

export type { TransactionRuleStatus };

function canCheckRuleStatus(
  transaction: TransactionEntity | null | undefined,
): transaction is TransactionEntity {
  // Need at least a payee or imported_payee to match category rules
  return Boolean(
    transaction && (transaction.payee || transaction.imported_payee),
  );
}

/**
 * Opens the rule editor for an existing rule, or for a new category rule
 * created from a transaction. `onSave` runs after the editor saves, so
 * callers can refresh the rule statuses they display.
 */
export function useRuleEditorActions(onSave?: () => void) {
  const dispatch = useDispatch();

  const openEditRule = (rule: RuleEntity) => {
    dispatch(
      pushModal({
        modal: {
          name: 'edit-rule',
          options: {
            rule,
            onSave,
          },
        },
      }),
    );
  };

  const openCreateRule = (transaction: TransactionEntity) => {
    const rule = createCategoryRuleFromTransaction(transaction);
    if (!rule) {
      // No payee or no category to build a rule from; never open the
      // editor with an empty condition or action.
      return;
    }
    dispatch(
      pushModal({
        modal: {
          name: 'edit-rule',
          options: {
            rule,
            onSave,
          },
        },
      }),
    );
  };

  return { openEditRule, openCreateRule };
}

export function useTransactionRuleStatus(
  transaction: TransactionEntity | null | undefined,
  enabled: boolean = true,
) {
  const [ruleStatus, setRuleStatus] = useState<TransactionRuleStatus | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const refresh = () => setRefreshCount(count => count + 1);
  const { openEditRule, openCreateRule } = useRuleEditorActions(refresh);

  useEffect(() => {
    if (!enabled || !canCheckRuleStatus(transaction)) {
      setRuleStatus(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    send('rule-check-transaction', { transaction })
      .then(res => {
        if (!cancelled) {
          setRuleStatus(res);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          console.error('Failed to check transaction rules', e);
          setRuleStatus(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    // Only the latest request may update state; a slower earlier
    // response must not overwrite a newer one.
    return () => {
      cancelled = true;
    };
  }, [enabled, transaction, refreshCount]);

  return {
    ruleStatus,
    isLoading,
    refresh,
    openEditRule,
    openCreateRule,
  };
}

/**
 * Batched rule-status check for a whole table of transactions: one
 * `rules-check-transactions` request instead of one request per row.
 * Returns statuses keyed by transaction id.
 */
export function useTransactionRuleStatuses(
  transactions: TransactionEntity[],
  enabled: boolean = true,
) {
  const [ruleStatuses, setRuleStatuses] = useState<
    Record<string, TransactionRuleStatus>
  >({});
  const [refreshCount, setRefreshCount] = useState(0);
  const refresh = () => setRefreshCount(count => count + 1);

  useEffect(() => {
    const eligible = enabled ? transactions.filter(canCheckRuleStatus) : [];
    if (eligible.length === 0) {
      setRuleStatuses({});
      return;
    }

    let cancelled = false;
    // Debounce so rapid table updates (scrolling, typing in a new
    // transaction) coalesce into a single request.
    const timeout = setTimeout(() => {
      send('rules-check-transactions', { transactions: eligible })
        .then(res => {
          if (!cancelled) {
            setRuleStatuses(res);
          }
        })
        .catch((e: unknown) => {
          if (!cancelled) {
            console.error('Failed to check transaction rules', e);
            setRuleStatuses({});
          }
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [enabled, transactions, refreshCount]);

  return { ruleStatuses, refresh };
}
