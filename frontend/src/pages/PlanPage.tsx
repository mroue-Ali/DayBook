import { useEffect, useRef, useState } from "react";
import {
  useAccounts,
  useBills,
  useCategories,
  useLoans,
  useSavings,
} from "../api/queries";
import type { Bill, BillRepeat, Loan, MoneyArea, Saving } from "../api/types";
import { MoveDialog } from "../components/Savings";
import { PaymentDialog } from "../components/LoanDialogs";
import { PayBillDialog } from "../components/Bills";
import { Icon } from "../components/Icon";
import { Empty, Money, QueryState, Segmented } from "../components/ui";
import { monthName, relativeDay, today } from "../lib/dates";
import { monthsAhead, type Repeating } from "../lib/fixed";
import { MONEY_AREAS } from "../lib/labels";
import { schedule } from "../lib/plan";

type Kind = "payment" | "loan" | "saving";

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "payment", label: "Fixed payments" },
  { kind: "loan", label: "Loans" },
  { kind: "saving", label: "Savings" },
];

type Item = {
  key: string;
  kind: Kind;
  name: string;
  day: string;
  amount: number;
  note?: string;
  /** Set on the next unpaid one of a fixed payment, which can be paid now, even ahead. */
  payable?: Bill;
  /** Set on the next planned payment of a loan I owe. */
  loan?: Loan;
  /** Set on the next planned one of a saving. */
  saving?: Saving;
};

const MONTHS = 12;

/** Everything I'm meant to pay or put away, month by month: one place to prepare. */
export function PlanPage() {
  const bills = useBills();
  const loans = useLoans();
  const savings = useSavings();
  const accounts = useAccounts();
  const categories = useCategories();
  const [paying, setPaying] = useState<Bill | null>(null);
  const [saving, setSaving] = useState<Saving | null>(null);
  const [payingLoan, setPayingLoan] = useState<{
    loan: Loan;
    amount: number;
  } | null>(null);
  const [area, setArea] = useState<MoneyArea>("personal");
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = strip.current;
    const selected = container?.children[index];
    if (!container || !(selected instanceof HTMLElement)) return;
    const relative =
      selected.getBoundingClientRect().left -
      container.getBoundingClientRect().left;
    if (
      relative < 0 ||
      relative + selected.offsetWidth > container.clientWidth
    ) {
      container.scrollLeft +=
        relative - (container.clientWidth - selected.offsetWidth) / 2;
    }
  }, [index]);

  if (
    !bills.data ||
    !loans.data ||
    !savings.data ||
    !accounts.data ||
    !categories.data
  ) {
    return (
      <QueryState queries={[bills, loans, savings, accounts, categories]} />
    );
  }

  // One list of items per month, for the next twelve months.
  const byMonth: Item[][] = Array.from({ length: MONTHS }, () => []);
  const now = today();

  monthsAhead(
    bills.data.filter((b) => b.area === area),
    MONTHS,
  ).forEach((m, i) => {
    for (const d of m.dues) {
      byMonth[i].push({
        key: `p${d.bill.id}-${d.day}`,
        kind: "payment",
        name: d.bill.name,
        day: d.day,
        amount: d.amount,
        payable: d.day === d.bill.due_on ? d.bill : undefined,
      });
    }
  });

  const firstMonth = now.slice(0, 7);
  for (const loan of loans.data) {
    if (
      loan.area !== area ||
      loan.direction !== "i_owe" ||
      loan.settled ||
      !loan.due_on
    )
      continue;
    for (const [n, p] of schedule(loan.remaining, loan.due_on).entries()) {
      const [y, m] = p.day.split("-").map(Number);
      const [fy, fm] = firstMonth.split("-").map(Number);
      const i = (y - fy) * 12 + (m - fm);
      if (i >= 0 && i < MONTHS) {
        byMonth[i].push({
          key: `l${loan.id}-${p.day}`,
          kind: "loan",
          name: loan.counterparty,
          day: p.day,
          amount: p.amount,
          note: `Pays off by ${relativeDay(loan.due_on)}`,
          loan: n === 0 ? loan : undefined,
        });
      }
    }
  }

  // Savings are personal money only.
  if (area === "personal") {
    const plans: Repeating[] = savings.data
      .filter((s) => s.repeat !== "none" && s.plan_amount && s.due_on)
      .map((s) => ({
        id: s.id,
        name: s.name,
        amount: s.plan_amount!,
        repeat: s.repeat as BillRepeat,
        due_on: s.due_on!,
      }));
    monthsAhead(plans, MONTHS).forEach((m, i) => {
      for (const d of m.dues) {
        byMonth[i].push({
          key: `s${d.bill.id}-${d.day}`,
          saving: savings.data.find(
            (s) => s.id === d.bill.id && s.due_on === d.day,
          ),
          kind: "saving",
          name: d.bill.name,
          day: d.day,
          amount: d.amount,
        });
      }
    });
  }

  const totals = byMonth.map((items) =>
    items.reduce((s, x) => s + x.amount, 0),
  );
  const items = [...byMonth[index]].sort(
    (a, b) => a.day.localeCompare(b.day) || a.kind.localeCompare(b.kind),
  );
  const month = monthsAhead([], MONTHS)[index].month;
  const days = [...new Set(items.map((x) => x.day))];

  return (
    <>
      <header className="page-head">
        <h1>Plan</h1>
        <Segmented
          label="Area"
          value={area}
          options={MONEY_AREAS}
          onChange={setArea}
        />
      </header>

      <div ref={strip} className="plan-months" role="group" aria-label="Month">
        {totals.map((total, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            <span className="meta">
              {monthName(monthsAhead([], MONTHS)[i].month)}
            </span>
            <Money cents={total} />
          </button>
        ))}
      </div>

      <div className="columns">
        <section className="card">
          <div className="month">
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous month"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              <Icon name="left" />
            </button>
            <h2>{monthName(month)}</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next month"
              disabled={index === MONTHS - 1}
              onClick={() => setIndex(index + 1)}
            >
              <Icon name="right" />
            </button>
          </div>
          {items.length === 0 ? (
            <Empty>Nothing planned this month.</Empty>
          ) : (
            days.map((day) => (
              <div key={day} className="plan-day">
                <h3 className={day < now ? "late" : ""}>
                  {day < now
                    ? `Late, was due ${relativeDay(day)}`
                    : relativeDay(day)}
                </h3>
                <ul className="rows">
                  {items
                    .filter((x) => x.day === day)
                    .map((x) => (
                      <li key={x.key} className="entry">
                        <span className="entry-text">
                          <span dir="auto">{x.name}</span>
                          <span className="meta">
                            <span className={`chip ${x.kind}`}>
                              {KINDS.find((k) => k.kind === x.kind)!.label}
                            </span>
                            {x.note}
                          </span>
                        </span>
                        <Money cents={x.amount} />
                        {x.payable && (
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => setPaying(x.payable!)}
                          >
                            Pay
                          </button>
                        )}
                        {x.saving && (
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => setSaving(x.saving!)}
                          >
                            Add
                          </button>
                        )}
                        {x.loan && (
                          <button
                            type="button"
                            className="btn small"
                            onClick={() =>
                              setPayingLoan({ loan: x.loan!, amount: x.amount })
                            }
                          >
                            Pay
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            ))
          )}
        </section>

        <div className="stack side">
          <section className="card">
            <h2>{monthName(month)} in total</h2>
            <ul className="rows">
              {KINDS.filter(
                (k) => area === "personal" || k.kind !== "saving",
              ).map((k) => (
                <li key={k.kind} className="entry">
                  <span className="entry-text">
                    <span className={`chip ${k.kind}`}>{k.label}</span>
                  </span>
                  <Money
                    cents={items
                      .filter((x) => x.kind === k.kind)
                      .reduce((s, x) => s + x.amount, 0)}
                  />
                </li>
              ))}
              <li className="entry">
                <strong className="entry-text">Total to prepare</strong>
                <span className="big">
                  <Money cents={totals[index]} />
                </span>
              </li>
            </ul>
          </section>
        </div>
      </div>
      {saving && (
        <MoveDialog
          saving={saving}
          kind="deposit"
          planned
          accounts={accounts.data}
          onClose={() => setSaving(null)}
        />
      )}
      {payingLoan && (
        <PaymentDialog
          loan={payingLoan.loan}
          amount={payingLoan.amount}
          accounts={accounts.data}
          categories={categories.data}
          onClose={() => setPayingLoan(null)}
        />
      )}
      {paying && (
        <PayBillDialog
          bill={paying}
          accounts={accounts.data}
          onClose={() => setPaying(null)}
        />
      )}
    </>
  );
}
