"""Kept money: what I put aside for the next one of a payment, a loan or a saving.

A pot is a number I declare, not a sum of entries: the money stays in my account. It is
personal only, and never more than what its next one needs.
"""

from app.ledger import bad_request
from app.models import Bill, Loan, LoanDirection, MoneyArea, Saving


def bill_cap(bill: Bill) -> int:
    return bill.amount if bill.area is MoneyArea.personal else 0


def loan_cap(loan: Loan) -> int:
    """What is left to pay, for a personal loan I owe that has a due date.

    Without one it is in no plan: a pot would leave Left to spend with no row to show why.
    """
    if loan.area is not MoneyArea.personal or loan.direction is not LoanDirection.i_owe:
        return 0
    if loan.due_on is None:
        return 0
    return max(loan.amount - sum(p.amount for p in loan.payments), 0)


def saving_cap(saving: Saving) -> int:
    return saving.plan_amount or 0


def cap_of(target: Bill | Loan | Saving) -> int:
    if isinstance(target, Bill):
        return bill_cap(target)
    if isinstance(target, Loan):
        return loan_cap(target)
    return saving_cap(target)


def must_be_personal(target: Bill | Loan | Saving) -> None:
    if isinstance(target, Bill) and target.area is not MoneyArea.personal:
        raise bad_request("Only personal money is kept")
    if isinstance(target, Loan) and (
        target.area is not MoneyArea.personal or target.direction is not LoanDirection.i_owe
    ):
        raise bad_request("Only personal money is kept, for what you owe")


def set_pot(target: Bill | Loan | Saving, kept: int) -> None:
    """Never below zero, never more than the next one needs."""
    target.kept = max(min(kept, cap_of(target)), 0)


def spend(target: Bill | Loan | Saving, amount: int) -> None:
    """A payment was made: it takes from the pot first."""
    set_pot(target, target.kept - amount)
