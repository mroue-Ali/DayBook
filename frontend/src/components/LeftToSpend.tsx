import { Link } from 'react-router'
import { useLeftToSpend } from '../api/queries'
import { Icon } from './Icon'
import { Money, QueryState } from './ui'

/** What I can still spend this month once everything planned is paid, and how that was reached. */
export function LeftToSpend({ month }: { month: string }) {
  const { data, queries } = useLeftToSpend()
  return (
    <section className="card left-to-spend">
      <div className="side-head">
        <h2>Left to spend in {month}</h2>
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
                  'for today, the last day of the month'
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
              <Money cents={data.balance} /> in your personal accounts, minus{' '}
              <Money cents={data.planned} /> still to pay or save this month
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
