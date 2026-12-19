import { useEffect, useState } from 'react';
import { apiRequest } from '../utils/api';
import { useDeployment } from '../context/deployment';
import './commerce.css';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const plans = ['lite', 'pro', 'max'];

export default function PromotionPanel({ current, onCheckout, onClaim }) {
  const { promotions } = useDeployment();
  const [offers, setOffers] = useState([]);
  const [plan, setPlan] = useState(() => plans.find((id) => id !== current));
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!promotions) return;
    let active = true;
    apiRequest('/payment/offers')
      .then((rows) => {
        if (active) setOffers(rows);
      })
      .catch(() => {
        if (active) setMessage('Offers are unavailable. You can still check a coupon.');
      });
    return () => {
      active = false;
    };
  }, [promotions, current]);

  async function submit(input, claim = false) {
    setBusy(true);
    setPreview(null);
    setMessage('');
    try {
      if (claim) {
        await apiRequest('/payment/offers/' + input.offerId + '/claim', { method: 'POST' });
        setOffers((rows) => rows.filter((row) => row.id !== input.offerId));
        await onClaim();
        setMessage('Upgrade claimed.');
      } else {
        const { quote } = await apiRequest('/payment/promo/validate', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        setPreview({ input, quote });
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!promotions) return null;
  return (
    <section className="wp-panel commerce" aria-label="Promotions">
      <h2 className="wp-title-card">Coupons and offers</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit({ planId: plan, couponCode: code.trim() });
        }}
      >
        <label>
          Plan
          <select
            disabled={busy}
            value={plan}
            onChange={(e) => {
              setPreview(null);
              setPlan(e.target.value);
            }}
          >
            {plans
              .filter((id) => id !== current)
              .map((id) => (
                <option key={id} value={id}>
                  {id.toUpperCase()}
                </option>
              ))}
          </select>
        </label>
        <label>
          Coupon code
          <input
            required
            maxLength={64}
            disabled={busy}
            value={code}
            onChange={(e) => {
              setPreview(null);
              setCode(e.target.value);
            }}
          />
        </label>
        <button className="wp-btn wp-btn-secondary" disabled={busy || !code.trim()}>
          Preview discount
        </button>
      </form>
      {offers.map((offer) => {
        const gift = offer.offer_type === 'complimentary_upgrade';
        return (
          <div className="commerce-row" key={offer.id}>
            <span>
              {offer.plan_id.toUpperCase()} ·{' '}
              {gift
                ? 'Complimentary upgrade'
                : (offer.discount_type === 'percentage'
                    ? offer.discount_value + '%'
                    : money.format(offer.discount_value)) + ' off'}
              {offer.expires_at && ' · Expires ' + new Date(offer.expires_at).toLocaleDateString()}
            </span>
            <button
              className="wp-btn wp-btn-secondary"
              disabled={busy}
              onClick={() => submit({ planId: offer.plan_id, offerId: offer.id }, gift)}
            >
              {gift ? 'Claim upgrade' : 'Preview offer'}
            </button>
          </div>
        );
      })}
      <div role="status">
        {message}
        {preview && (
          <div className="commerce-row">
            <span className="wp-metric-mono">
              {preview.quote.planId.toUpperCase()} · {money.format(preview.quote.grossAmount)} −{' '}
              {money.format(preview.quote.discountAmount)} = {money.format(preview.quote.finalAmount)}
            </span>
            <button
              className="wp-btn wp-btn-primary"
              disabled={busy}
              onClick={() => onCheckout(preview.input, preview.quote)}
            >
              Pay {money.format(preview.quote.finalAmount)}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
