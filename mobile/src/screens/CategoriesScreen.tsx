import React, { useCallback, useMemo, useState } from 'react';
import { Text } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import { archiveCategory, getCategories } from '../lib/api';
import type { Category, CategoryKind } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { makeStyles } from '../context/ThemeContext';
import {
  AppHeader,
  Button,
  Card,
  Divider,
  Empty,
  ErrorNote,
  FadeIn,
  Loading,
  Row,
  Screen,
  Segmented,
} from '../components/ui';
import { CategorySheet } from '../components/CategorySheet';
import { spacing, type } from '../lib/theme';
import * as haptics from '../lib/haptics';

export default function CategoriesScreen() {
  const { household } = useAuth();
  const navigation = useNavigation();
  const s = useStyles();

  const [kind, setKind] = useState<CategoryKind>('expense');
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // One sheet for add and rename. The category outlives `open` so the sheet
  // keeps its title while it slides away.
  const [sheet, setSheet] = useState<{ open: boolean; category: Category | null }>({
    open: false,
    category: null,
  });
  const openSheet = (category: Category | null) => setSheet({ open: true, category });
  const closeSheet = () => setSheet((prev) => ({ ...prev, open: false }));

  const load = useCallback(async () => {
    if (!household) return;
    try {
      setCategories(await getCategories(household.id));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [household]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const visible = useMemo(() => categories.filter((c) => c.kind === kind), [categories, kind]);

  async function hide(category: Category) {
    closeSheet();
    try {
      await archiveCategory(category.id);
      haptics.succeeded();
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (loading) return <Loading />;

  return (
    <Screen
      header={
        <AppHeader
          title="Categories"
          subtitle="What you spend on and earn from"
          onBack={() => navigation.goBack()}
        />
      }
      footer={
        <Button
          title={kind === 'income' ? 'Add an income category' : 'Add an expense category'}
          size="lg"
          icon="plus"
          onPress={() => openSheet(null)}
          full
        />
      }
    >
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Expenses', tone: 'expense' },
          { value: 'income', label: 'Income', tone: 'income' },
        ]}
      />

      <ErrorNote>{error}</ErrorNote>

      {visible.length === 0 ? (
        <Card>
          <Empty
            icon="tag"
            title="No categories here yet"
            body="Categories are what make the monthly report worth reading."
            action="Add one"
            onAction={() => openSheet(null)}
          />
        </Card>
      ) : (
        <FadeIn>
          <Card flush>
            {visible.map((c, i) => (
              <React.Fragment key={c.id}>
                {i > 0 && <Divider inset={spacing.lg} />}
                <Row
                  icon="tag"
                  iconTone={kind}
                  title={c.name}
                  chevron
                  onPress={() => openSheet(c)}
                />
              </React.Fragment>
            ))}
          </Card>
        </FadeIn>
      )}

      {visible.length > 0 && (
        <Text style={s.tip}>
          Tap one to rename or hide it. Hidden categories stay on past transactions, and adding the
          same name again brings it back.
        </Text>
      )}

      <CategorySheet
        visible={sheet.open}
        householdId={household!.id}
        kind={kind}
        category={sheet.category}
        onClose={closeSheet}
        onSaved={() => {
          closeSheet();
          load();
        }}
        onHide={sheet.category ? () => hide(sheet.category!) : undefined}
      />
    </Screen>
  );
}

const useStyles = makeStyles((t) => ({
  tip: { ...type.tiny, color: t.colors.faint, textAlign: 'center', marginTop: spacing.sm },
}));
