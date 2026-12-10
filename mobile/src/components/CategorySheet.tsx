import React, { useEffect, useState } from 'react';

import { createCategory, renameCategory } from '../lib/api';
import type { Category, CategoryKind } from '../lib/types';
import { Button, ErrorNote, Field, Input, Sheet } from './ui';
import * as haptics from '../lib/haptics';

/**
 * Add or rename a category. Shared by the Categories screen and the
 * transaction form, which uses it to add one without abandoning the entry.
 */
export function CategorySheet({
  visible,
  householdId,
  kind,
  category,
  onClose,
  onSaved,
  onHide,
}: {
  visible: boolean;
  householdId: string;
  /** Kind of a new category. A rename keeps the category's own kind. */
  kind: CategoryKind;
  /** The category to rename. Leave out to add a new one. */
  category?: Category | null;
  onClose: () => void;
  onSaved: (category: Category) => void;
  /** When renaming, offers a "Hide" button that calls this. */
  onHide?: () => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const forKind = category?.kind ?? kind;

  // Start from the current name each time it opens, not whatever was left typed.
  useEffect(() => {
    if (visible) {
      setName(category?.name ?? '');
      setError(null);
    }
  }, [visible, category]);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      haptics.failed();
      return setError('Give it a name.');
    }

    setBusy(true);
    setError(null);
    try {
      let saved: Category;
      if (category) {
        await renameCategory(category.id, trimmed);
        saved = { ...category, name: trimmed };
      } else {
        saved = await createCategory(householdId, trimmed, forKind);
      }
      haptics.succeeded();
      onSaved(saved);
    } catch (e: any) {
      haptics.failed();
      setError(e.message ?? 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={
        category
          ? 'Rename category'
          : forKind === 'income'
            ? 'New income category'
            : 'New expense category'
      }
    >
      <Field label="Name">
        <Input
          value={name}
          onChangeText={setName}
          placeholder={forKind === 'income' ? 'Freelance, Gifts…' : 'Subscriptions, Pets…'}
          autoCapitalize="sentences"
          returnKeyType="done"
          onSubmitEditing={save}
        />
      </Field>

      <ErrorNote>{error}</ErrorNote>

      <Button
        title={category ? 'Save name' : 'Add category'}
        size="lg"
        icon="check"
        onPress={save}
        loading={busy}
        full
      />
      {category && onHide ? (
        <Button title="Hide this category" variant="ghost" icon="archive" onPress={onHide} />
      ) : (
        <Button title="Cancel" variant="ghost" onPress={onClose} />
      )}
    </Sheet>
  );
}
