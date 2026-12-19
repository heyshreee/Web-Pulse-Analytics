import { useEffect, useState } from 'react';
import { useDeployment } from '../context/deployment';
import { apiRequest } from '../utils/api';
import '../components/commerce.css';

const plans = ['lite', 'pro', 'max'];
const quotas = ['projects', 'monthly_events', 'origins_per_project', 'team_members', 'retention_days'];

function Discount() {
  return (
    <>
      <label>
        Discount
        <select name="discountType">
          <option value="percentage">Percentage</option>
          <option value="fixed_inr">Fixed INR</option>
        </select>
      </label>
      <label>
        Value
        <input required name="discountValue" type="number" min="0.01" step="0.01" />
      </label>
    </>
  );
}

function Account() {
  return (
    <label>
      Account ID
      <input name="userId" required maxLength={36} pattern="[a-fA-F0-9-]{36}" placeholder="User UUID" />
    </label>
  );
}

function discountFields(data) {
  return { discountType: data.discountType, discountValue: Number(data.discountValue) };
}

export default function Admin() {
  const { promotions } = useDeployment();
  const [coupons, setCoupons] = useState([]);
  const [offers, setOffers] = useState([]);
  const [gift, setGift] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [version, refresh] = useState(0);
  useEffect(() => {
    if (!promotions) return;
    let active = true;
    Promise.all([apiRequest('/admin/coupons'), apiRequest('/admin/offers')])
      .then(([codes, rows]) => {
        if (active) {
          setCoupons(codes);
          setOffers(rows);
        }
      })
      .catch(() => {
        if (active) setStatus('Could not load promotion records.');
      });
    return () => {
      active = false;
    };
  }, [promotions, version]);
  async function save(path, method, body, form) {
    if (busy) return;
    setBusy(true);
    setStatus('');
    try {
      await apiRequest('/admin/' + path, { method, body: JSON.stringify(body) });
      form?.reset();
      if (path === 'offers') setGift(false);
      setStatus('Changes saved.');
      refresh((v) => v + 1);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const expiresAt = data.expiry ? new Date(data.expiry).toISOString() : null;
    if (form.name === 'limits')
      return save(
        'users/' + encodeURIComponent(data.userId) + '/limits',
        'PATCH',
        { [data.quota]: data.value === '' ? null : Number(data.value) },
        form,
      );
    if (form.name === 'offers')
      return save(
        'offers',
        'POST',
        {
          userId: data.userId,
          planId: data.planId,
          offerType: data.offerType,
          expiresAt,
          ...(gift ? {} : discountFields(data)),
        },
        form,
      );
    return save(
      'coupons',
      'POST',
      {
        code: data.code,
        plans: data.planId ? [data.planId] : plans,
        perUserLimit: Number(data.personal),
        maxRedemptions: data.maximum ? Number(data.maximum) : null,
        expiresAt,
        ...discountFields(data),
      },
      form,
    );
  }
  return (
    <div className="space-y-3">
      <h1 className="wp-title-page">Administration</h1>
      <p className="text-xs" role="status">
        {status}
      </p>
      {promotions && (
        <>
          <section className="commerce wp-panel">
            <h2 className="wp-title-card">Coupons</h2>
            <form name="coupons" onSubmit={submit}>
              <label>
                Code
                <input name="code" required maxLength={64} />
              </label>
              <label>
                Plan
                <select name="planId">
                  <option value="">All paid plans</option>
                  {plans.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <Discount />
              <label>
                Total uses
                <input name="maximum" type="number" min="1" placeholder="Unlimited" />
              </label>
              <label>
                Uses per account
                <input name="personal" required type="number" min="1" defaultValue="1" />
              </label>
              <label>
                Expires locally
                <input name="expiry" type="datetime-local" />
              </label>
              <button disabled={busy} className="wp-btn wp-btn-primary">
                Create coupon
              </button>
            </form>
            {coupons.map((c) => (
              <div key={c.id} className="commerce-row">
                <span className="wp-metric-mono">
                  {c.code} · {c.discount_value}
                  {c.discount_type === 'percentage' ? '%' : ' INR'} · {c.applicable_plans.join(', ')} ·{' '}
                  {c.redemption_count} used
                </span>
                <button
                  className="wp-btn wp-btn-secondary"
                  disabled={busy}
                  onClick={() => save('coupons/' + c.id, 'PATCH', { active: !c.is_active })}
                >
                  {c.is_active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </section>
          <section className="commerce wp-panel">
            <h2 className="wp-title-card">Targeted offers</h2>
            <form name="offers" onSubmit={submit}>
              <Account />
              <label>
                Plan
                <select name="planId">
                  {plans.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label>
                Offer
                <select name="offerType" onChange={(e) => setGift(e.target.value === 'complimentary_upgrade')}>
                  <option value="plan_discount">Discount</option>
                  <option value="complimentary_upgrade">Complimentary upgrade</option>
                </select>
              </label>
              {!gift && <Discount />}
              <label>
                Expires locally
                <input name="expiry" type="datetime-local" />
              </label>
              <button disabled={busy} className="wp-btn wp-btn-primary">
                Issue offer
              </button>
            </form>
            {offers.map((o) => (
              <div key={o.id} className="commerce-row">
                <span className="wp-metric-mono">
                  {o.user_id} · {o.plan_id} · {o.offer_type.replaceAll('_', ' ')} · {o.status}
                </span>
                {o.status === 'active' && (
                  <button
                    disabled={busy}
                    className="wp-btn wp-btn-secondary"
                    onClick={() => save('offers/' + o.id, 'DELETE')}
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </section>
        </>
      )}
      <section className="commerce wp-panel">
        <h2 className="wp-title-card">Account limits</h2>
        <form name="limits" onSubmit={submit}>
          <Account />
          <label>
            Quota
            <select name="quota">
              {quotas.map((q) => (
                <option key={q} value={q}>
                  {q.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label>
            Limit
            <input name="value" type="number" min="0" placeholder="Blank restores plan limit" />
          </label>
          <button disabled={busy} className="wp-btn wp-btn-primary">
            Save limit
          </button>
        </form>
      </section>
    </div>
  );
}
