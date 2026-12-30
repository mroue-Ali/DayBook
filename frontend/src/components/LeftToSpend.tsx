import { Link } from 'react-router'
import { useLeftToSpend } from '../api/queries'
import { shortDay } from '../lib/dates'
import { Icon } from './Icon'
import { Money, QueryState } from './ui'

/**
 * What I can still spend until the next salary (or the end of the month when none is set up),
 * once what is kept and what is due before then are taken out, and how that was reached.
 */
export function LeftToSpend({ month }: { month: string }) {
  const { data, queries } = useLeftToSpend()
  return (
    <section className="card left-to-spend">
      <div className="side-head">
        <h2>
          {!data?.until
            ? `Left to spend in ${month}`
            : data.days === 1
              ? 'Left to spend today'
              : `Left to spend until ${shortDay(data.until)}`}
        </h2>
        <Link className="text-link" to="/plan">
          View plan <Icon name="arrow" size={16} />
        </Link>
      </div>
      {!data ? (
        <QueryState queries={queries} />
      ) : (
        <>
          <p className="left-value">
            <strong className={data.left < 0 ? 'big late' : 'big'}>
              <Money cents={data.left} />
            </strong>
            {data.left > 0 && (
              <span className="meta">
                {data.days === 1 ? (
                  data.until ? (
                    'until you are paid'
                  ) : (
                    'for today, the last day of the month'
                  )
                ) : (
                  <span>
                    about <Money cents={data.perDay} /> a day for {data.days} days
                  </span>
                )}
              </span>
            )}
            {data.left < 0 && (
              <span className="meta">
                <span>
                  You need <Money cents={-data.left} /> more to cover what’s planned.
                </span>
              </span>
            )}
          </p>
          <p className="meta">
            <span>
              <Money cents={data.balance} /> in your personal accounts
              {data.kept > 0 && (
                <>
                  , minus <Money cents={data.kept} /> kept for payments
                </>
              )}
              , minus <Money cents={data.planned} />{' '}
              {data.until ? 'due before your next salary' : 'still to pay or save this month'}
              {data.kept > 0 && ' and not kept yet'}
            </span>
          </p>
          {data.undated > 0 && (
            <p className="meta">
              <span>
                Not counted: <Money cents={data.undated} /> you owe{' '}
                <Link to="/loans">without a due date</Link>
              </span>
            </p>
          )}
        </>
      )}
    </section>
  )
}
