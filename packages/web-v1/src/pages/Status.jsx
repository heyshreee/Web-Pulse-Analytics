import { useEffect, useState } from 'react';
import { Navigate, useOutletContext } from 'react-router-dom';
import { nextIncidentState, statusFields, statusLink } from '@webpulse/utilities';
import { apiRequest } from '../utils/api';
import './Status.css';

const read = async (path, signal) => (await apiRequest('/status/' + path, { signal })).data;
function useList(path, revision = 0) {
  const [state, set] = useState({});
  useEffect(() => {
    if (!path) return;
    const ctl = new AbortController();
    read(path, ctl.signal)
      .then((rows) => {
        if (!ctl.signal.aborted) set({ path, revision, rows });
      })
      .catch(() => {
        if (!ctl.signal.aborted) set({ path, revision, error: true });
      });
    return () => ctl.abort();
  }, [path, revision]);
  return state.path === path && state.revision === revision ? state : {};
}
function visibility(value = false) {
  return (
    <label>
      Visibility
      <select name="visible" defaultValue={String(value)}>
        <option value="false">Private</option>
        <option value="true">Public</option>
      </select>
    </label>
  );
}
function form(handler) {
  return (event) => {
    event.preventDefault();
    handler(statusFields(new FormData(event.currentTarget)));
  };
}
function Components({ items, save, base }) {
  const fields = (c) => (
    <>
      <label>
        Component name
        <input required maxLength={100} name="name" defaultValue={c.name} />
      </label>
      <label>
        Order
        <input type="number" name="position" min="0" max="10000" defaultValue={c.position ?? 0} required />
      </label>
      {visibility(c.visible)}
    </>
  );
  return (
    <section>
      <h2>Components</h2>
      <p>Only public components appear on the published page.</p>
      <form className="line" onSubmit={form((body) => save(base + '/components', 'POST', body))}>
        {fields({})}
        <button className="primary">Add component</button>
      </form>
      {items.map((c) => (
        <details key={c.id}>
          <summary>
            {c.name} · {c.visible ? 'Public' : 'Private'}
          </summary>
          <form className="line" onSubmit={form((body) => save('components/' + c.id, 'PATCH', body))}>
            {fields(c)}
            <button>Save component</button>
          </form>
          <button
            type="button"
            onClick={() => confirm('Delete this component?') && save('components/' + c.id, 'DELETE')}
          >
            Delete component
          </button>
        </details>
      ))}
    </section>
  );
}
function Checks({ id }) {
  const [cursor, setCursor] = useState('');
  const [refresh, setRefresh] = useState(0);
  const { rows, error } = useList(
    'monitors/' + id + '/checks?limit=10' + (cursor ? '&cursor=' + cursor : ''),
    refresh,
  );
  return (
    <div>
      <h3>Recent checks</h3>
      {error ? (
        <p role="alert">Could not read checks.</p>
      ) : !rows ? (
        <p>Loading…</p>
      ) : rows.items.length ? (
        rows.items.map((c) => (
          <p key={c.id}>
            <time>{new Date(c.scheduled_at).toLocaleString()}</time> · {c.outcome} · {c.http_code ?? '—'} ·{' '}
            {c.latency_ms == null ? '—' : c.latency_ms + ' ms'} {c.maintenance ? '· Maintenance' : ''}
            {c.regions && (
              <span>
                {' '}
                · Primary {c.regions.primary} · Peer {c.regions.peer}
              </span>
            )}
          </p>
        ))
      ) : (
        <p>No observations yet.</p>
      )}
      <button
        onClick={() => {
          setCursor('');
          setRefresh((r) => r + 1);
        }}
      >
        Latest checks
      </button>{' '}
      {rows?.next_cursor && <button onClick={() => setCursor(rows.next_cursor)}>Older checks</button>}
    </div>
  );
}
function Monitors({ items, components, intervals, save, refresh }) {
  function controls(m = {}) {
    return (
      <form onSubmit={form((body) => save(m.id ? 'monitors/' + m.id : 'monitors', m.id ? 'PATCH' : 'POST', body))}>
        <div className="line">
          {!m.id && (
            <label>
              Component
              <select name="componentId" required>
                {components.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="wide">
            Target URL
            <input
              name="targetUrl"
              type="url"
              required
              defaultValue={m.target_url}
              placeholder="https://service.example.com/health"
            />
          </label>
          <label>
            Interval
            <select name="intervalSeconds" defaultValue={m.interval_seconds}>
              {intervals.map((i) => (
                <option key={i} value={i}>
                  {i} seconds
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="line">
          {[
            ['Expected code', 'expectedCode', m.expected_code ?? 200, 100, 599],
            ['Timeout (ms)', 'timeoutMs', m.timeout_ms ?? 5000, 500, 10000],
            ['Failures to open', 'failureThreshold', m.failure_threshold ?? 3, 2, 20],
            ['Checks to recover', 'recoveryThreshold', m.recovery_threshold ?? 2, 2, 20],
          ].map(([title, key, value, min, max]) => (
            <label key={key}>
              {title}
              <input name={key} type="number" required min={min} max={max} defaultValue={value} />
            </label>
          ))}
        </div>
        <button className="primary">{m.id ? 'Save monitor' : 'Add monitor'}</button>
      </form>
    );
  }
  return (
    <section>
      <h2>Monitors</h2>
      <p>
        Use HTTP or HTTPS without credentials, query parameters or custom ports. Changing the target requires new
        DNS proof.
      </p>
      {!components.length ? (
        <p>Add a component first.</p>
      ) : !intervals.length ? (
        <p>Monitoring is unavailable.</p>
      ) : (
        controls()
      )}
      {items.map((m) => (
        <article key={m.id}>
          <h3>
            {components.find((c) => c.id === m.component_id)?.name} · {m.verification}
          </h3>
          <code>{m.target_url}</code>
          {m.challenge && (
            <div className="proof">
              <p>Add a DNS TXT record before {new Date(m.challenge_expires_at).toLocaleString()}.</p>
              <code>_webpulse-status.{new URL(m.target_url).hostname}</code>
              <code>webpulse-status={m.challenge}</code>
            </div>
          )}
          <div className="line">
            <button onClick={refresh}>Refresh verification</button>
            <button
              onClick={() =>
                confirm('Replace the DNS challenge and suspend checks?') &&
                save('monitors/' + m.id + '/verify', 'POST')
              }
            >
              Renew challenge
            </button>
          </div>
          <Checks id={m.id} />
          <details>
            <summary>Edit monitor</summary>
            {controls(m)}
            <button
              onClick={() => confirm('Delete this monitor and its history?') && save('monitors/' + m.id, 'DELETE')}
            >
              Delete monitor
            </button>
          </details>
        </article>
      ))}
    </section>
  );
}
function Settings({ page, base, save, appearance }) {
  return (
    <section>
      <h2>{appearance ? 'Appearance' : 'Page settings'}</h2>
      <form className="line" onSubmit={form((data) => save(base, 'PATCH', data))}>
        {appearance ? (
          <>
            <label>
              Display name
              <input name="name" defaultValue={page.name} required maxLength={100} />
            </label>
            <label>
              Logo initials
              <input name="monogram" defaultValue={page.monogram ?? ''} maxLength={3} pattern="[A-Za-z0-9]*" />
            </label>
            <label>
              Logo color
              <input name="color" type="color" defaultValue={page.color ?? '#212121'} />
            </label>
          </>
        ) : (
          <label>
            Page slug
            <input name="slug" required maxLength={63} defaultValue={page.slug} />
          </label>
        )}
        <button className="primary">{appearance ? 'Save appearance' : 'Save settings'}</button>
      </form>
      {!appearance && (
        <>
          <p>
            Changing the slug retires the previous public address. Archiving withdraws the page and stops
            monitoring.
          </p>
          <button onClick={() => confirm('Archive this page?') && save(base, 'DELETE', undefined, 'archive')}>
            Archive page
          </button>
        </>
      )}
    </section>
  );
}
function EventFields({ components, item = {}, maintenance = false }) {
  return (
    <>
      <div className="line">
        <label>
          {maintenance ? 'Window title' : 'Incident title'}
          <input name="title" required maxLength={160} defaultValue={item.title} />
        </label>
        {maintenance ? (
          <>
            <label>
              Starts (UTC)
              <input type="datetime-local" name="startsAt" required defaultValue={item.starts_at?.slice(0, 16)} />
            </label>
            <label>
              Ends (UTC)
              <input type="datetime-local" name="endsAt" required defaultValue={item.ends_at?.slice(0, 16)} />
            </label>
          </>
        ) : (
          <label>
            Severity
            <select name="severity" defaultValue={item.severity || 'minor'}>
              {['minor', 'major', 'critical'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
        {visibility(item.visible)}
      </div>
      <label>
        Affected components
        <select name="componentIds" required multiple defaultValue={item.component_ids || []}>
          {components.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.visible ? '' : ' · Private'}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
function Incident({ id, components, save, reviews }) {
  const path = 'incidents/' + id;
  const { rows: item, error } = useList(path);
  if (!item) return <p>{error ? 'Incident unavailable.' : 'Loading incident…'}</p>;
  const next = nextIncidentState(item.state);
  return (
    <article>
      <h3>
        {item.title} · {item.state}
      </h3>
      <p>
        {item.severity} · {item.visible ? 'Public' : 'Private'} · {new Date(item.started_at).toLocaleString()}{' '}
        {item.resolved_at && ' – ' + new Date(item.resolved_at).toLocaleString()}
      </p>
      <details>
        <summary>Edit incident</summary>
        <form onSubmit={form((data) => save(path, 'PATCH', data))}>
          <EventFields components={components} item={item} />
          <button>Save incident</button>
        </form>
      </details>
      {next && <button onClick={() => save(path, 'PATCH', { state: next })}>Mark {next}</button>}
      {item.updates.map((u) => (
        <div className="proof" key={u.sequence}>
          <time>{new Date(u.created_at).toLocaleString()}</time>
          {u.message && (
            <p>
              {u.visible ? 'Public' : 'Private'} · {u.message}
            </p>
          )}
          {u.internal_note && <p>Internal · {u.internal_note}</p>}
        </div>
      ))}
      <form onSubmit={form((data) => save(path + '/updates', 'POST', data))}>
        <div className="line">
          <label>
            Update message
            <textarea name="message" maxLength={2000} />
          </label>
          <label>
            Internal note
            <textarea name="internalNote" maxLength={2000} />
          </label>
          <label>
            Update visibility
            <select name="visible">
              <option value="false">Private</option>
              <option value="true">Public message only</option>
            </select>
          </label>
        </div>
        <button>Post update</button>
      </form>
      {reviews && item.resolved_at && (
        <form onSubmit={form((data) => save(path + '/postmortems', 'POST', data))}>
          <label>
            Postmortem
            <textarea
              required
              name="message"
              maxLength={1900}
              defaultValue={item.updates
                .filter((u) => u.postmortem)
                .at(-1)
                ?.message.slice(13)}
            />
          </label>
          <label>
            Postmortem visibility
            <select name="visible">
              <option value="false">Draft</option>
              <option value="true">Publish and notify</option>
            </select>
          </label>
          <button>Save postmortem</button>
        </form>
      )}
    </article>
  );
}
function Operations({ page, save, components, maintenance, reviews }) {
  const base = 'pages/' + page.id;
  const path = base + (maintenance ? '/maintenance' : '/incidents');
  const { rows, error } = useList(path);
  if (!components.length) return <p>Add a component first.</p>;
  if (!rows) return <p>{error ? 'Could not read events.' : 'Loading events…'}</p>;
  return (
    <section>
      <h2>{maintenance ? 'Maintenance' : 'Incidents'}</h2>
      <p>Public events require a published page and public visibility for every affected component.</p>
      <form
        onSubmit={form((data) =>
          maintenance ? save(path, 'POST', data) : save('incidents', 'POST', { ...data, pageId: page.id }),
        )}
      >
        <EventFields components={components} maintenance={maintenance} />
        <button className="primary">{maintenance ? 'Schedule window' : 'Open incident'}</button>
      </form>
      {rows.map((item) =>
        maintenance ? (
          <article key={item.id}>
            <h3>
              {item.title} · {item.visible ? 'Public' : 'Private'}
            </h3>
            <p>
              {new Date(item.starts_at).toUTCString()} – {new Date(item.ends_at).toUTCString()}
            </p>
            <details>
              <summary>Edit maintenance</summary>
              <form onSubmit={form((data) => save('maintenance/' + item.id, 'PATCH', data))}>
                <EventFields components={components} item={item} maintenance />
                <button>Save window</button>
              </form>
            </details>
            <button
              onClick={() =>
                confirm('Cancel this maintenance window?') && save('maintenance/' + item.id, 'DELETE')
              }
            >
              Cancel window
            </button>
          </article>
        ) : (
          <Incident key={item.id} id={item.id} components={components} save={save} reviews={reviews} />
        ),
      )}
    </section>
  );
}
function Delivery({ page, base, save, subscribers, hooks }) {
  const [offset, setOffset] = useState(0);
  const { rows, error } = useList(base + (subscribers ? '/subscribers' : '/notifications') + '?offset=' + offset);
  return (
    <section>
      <h2>{subscribers ? 'Subscribers' : 'Notifications'}</h2>
      {subscribers && hooks && (
        <details>
          <summary>Add a webhook</summary>
          <form className="line" onSubmit={form((data) => save('webhooks', 'POST', { ...data, pageId: page.id }))}>
            <label>
              HTTPS destination
              <input required type="url" name="url" />
            </label>
            <label>
              Signing key (64 hex characters)
              <input required type="password" autoComplete="new-password" name="secret" pattern="[a-f0-9]{64}" />
            </label>
            <button>Add webhook</button>
          </form>
        </details>
      )}
      {subscribers ? (
        <>
          <p>Only confirmed subscribers receive incident emails. Disabling subscriptions cancels queued emails.</p>
          <button onClick={() => save(base + '/subscriptions', 'PATCH', { enabled: !page.subscriptions })}>
            {page.subscriptions ? 'Disable subscriptions' : 'Enable subscriptions'}
          </button>
        </>
      ) : (
        <p>Check the delivery ID with the provider before reconciling an uncertain result.</p>
      )}
      {error ? (
        <p role="alert">Records unavailable.</p>
      ) : !rows ? (
        <p>Loading…</p>
      ) : !rows.length ? (
        <p>No records yet.</p>
      ) : (
        rows.slice(0, 50).map((r) => (
          <div className="line bar" key={r.id}>
            <code>{r.masked}</code>
            {subscribers ? (
              <>
                <span>{r.verified_at ? 'Confirmed' : 'Pending'}</span>
                {hooks && r.challenge && !r.verified_at && (
                  <>
                    <code>
                      _webpulse-status.{r.masked} TXT webpulse-status={r.challenge}
                    </code>
                    <button onClick={() => save('webhooks/' + r.id + '/verify', 'POST')}>Verify webhook</button>
                  </>
                )}
                <button
                  onClick={() =>
                    confirm('Remove this subscriber and cancel queued messages?') &&
                    save('subscribers/' + r.id, 'DELETE')
                  }
                >
                  Remove subscriber
                </button>
              </>
            ) : (
              <>
                <span>
                  {r.kind} · {r.state} · {r.attempts} attempts
                </span>
                <time>{new Date(r.created_at).toLocaleString()}</time>
                {r.state === 'review' && (
                  <>
                    <code>{r.id}</code>
                    {[true, false].map((accepted) => (
                      <button
                        key={String(accepted)}
                        onClick={() =>
                          confirm('Record the provider result?') &&
                          save('notifications/' + r.id + '/review', 'POST', { accepted })
                        }
                      >
                        {accepted ? 'Mark delivered' : 'Mark failed'}
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        ))
      )}
      {offset > 0 && <button onClick={() => setOffset(offset - 50)}>Previous 50</button>}
      {rows?.length > 50 && <button onClick={() => setOffset(offset + 50)}>Next 50</button>}
    </section>
  );
}
function Workspace({ org }) {
  const manager = ['owner', 'admin'].includes(org.role);
  const [chosen, select] = useState('');
  const [tab, setTab] = useState('Overview');
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, notify] = useState('');
  const { rows: pages, error } = useList('pages?organizationId=' + org.id, revision);
  const page = pages?.find((p) => p.id === chosen);
  const base = page ? 'pages/' + page.id : '';
  const components = useList(base && base + '/components', revision);
  const monitors = useList(manager && base && base + '/monitors', revision);
  const refresh = () => reload((r) => r + 1);
  function choose(id) {
    select(id);
    setTab('Overview');
    notify('');
  }
  async function save(path, method, body, action) {
    if (busy) return;
    setBusy(true);
    notify('');
    try {
      const result = await apiRequest('/status/' + path, {
        method,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (action === 'new') choose(result.data.id);
      if (action === 'archive') choose('');
      refresh();
      notify('Saved');
    } catch (e) {
      notify(e.status === 409 ? 'Conflict. Check the slug, limits or linked resources.' : e.message);
    } finally {
      setBusy(false);
    }
  }
  if (error || components.error || monitors.error)
    return <p role="alert">Status access unavailable. Reload to try again.</p>;
  if (!pages) return <p>Loading pages…</p>;
  const url = page && statusLink(import.meta.env.VITE_STATUS_WEB_ORIGIN, page.slug);
  const ready = components.rows && (!manager || monitors.rows);
  return (
    <>
      <div role="status">{notice}</div>
      <fieldset disabled={busy}>
        <div className="line bar">
          <button onClick={() => choose('')}>All pages ({pages.length})</button>
          {page && (
            <>
              <h2>{page.name}</h2>
              <span>{page.published ? 'Published' : 'Draft'}</span>
              {page.published && url ? (
                <a href={url} target="_blank" rel="noreferrer">
                  View public page ↗
                </a>
              ) : (
                <code>/p/{page.slug}</code>
              )}
              {manager && (
                <button
                  className="primary"
                  onClick={() =>
                    confirm(
                      page.published ? 'Withdraw this public page?' : 'Publish this page and its visible content?',
                    ) && save(base + (page.published ? '/unpublish' : '/publish'), 'POST')
                  }
                >
                  {page.published ? 'Withdraw' : 'Publish'}
                </button>
              )}
            </>
          )}
        </div>
        {!page ? (
          <>
            <section>
              <h2>Organization overview</h2>
              {!pages.length && <p>No status pages yet.</p>}
              {pages.map((p) => (
                <div className="line bar" key={p.id}>
                  <h3>{p.name}</h3>
                  <code>/p/{p.slug}</code>
                  <span>{p.published ? 'Published' : 'Draft'}</span>
                  <button onClick={() => choose(p.id)}>Manage {p.name}</button>
                </div>
              ))}
            </section>
            {manager && (
              <section>
                <h2>Create a private page</h2>
                <form
                  className="line"
                  onSubmit={form((data) => save('pages', 'POST', { ...data, organizationId: org.id }, 'new'))}
                >
                  <label>
                    Page name
                    <input required name="name" maxLength={100} />
                  </label>
                  <label>
                    Page slug
                    <input required name="slug" maxLength={63} placeholder="service-health" />
                  </label>
                  <button className="primary">Create draft</button>
                </form>
              </section>
            )}
          </>
        ) : !ready ? (
          <p>Loading page…</p>
        ) : (
          <>
            {manager && (
              <nav aria-label="Status controls">
                {[
                  'Overview',
                  'Components',
                  'Monitors',
                  'Incidents',
                  'Maintenance',
                  ...(org.notifications ? ['Subscribers', 'Notifications'] : []),
                  'Appearance',
                  'Settings',
                ].map((name) => (
                  <button
                    key={name}
                    aria-pressed={tab === name}
                    onClick={() => {
                      setTab(name);
                      notify('');
                    }}
                  >
                    {name}
                  </button>
                ))}
              </nav>
            )}
            <div key={page.id + ':' + revision + ':' + tab}>
              {tab === 'Overview' && (
                <section>
                  <h2>Page overview</h2>
                  <div className="stats">
                    {[
                      ['Components', components.rows.length],
                      ['Public', components.rows.filter((c) => c.visible).length],
                      ...(manager
                        ? [
                            ['Monitors', monitors.rows.length],
                            ['Verified', monitors.rows.filter((m) => m.verification === 'verified').length],
                          ]
                        : []),
                    ].map(([label, n]) => (
                      <div key={label}>
                        {label}
                        <strong>{n}</strong>
                      </div>
                    ))}
                  </div>
                  <p>
                    {page.published ? 'Visible content is public.' : 'This draft is private until you publish it.'}
                  </p>
                  {components.rows.map((c) => (
                    <p key={c.id}>
                      {c.name} · {c.visible ? 'Public' : 'Private'}
                    </p>
                  ))}
                </section>
              )}
              {tab === 'Components' && <Components items={components.rows} base={base} save={save} />}
              {manager && org.notifications && ['Subscribers', 'Notifications'].includes(tab) && (
                <Delivery
                  hooks={org.webhooks}
                  page={page}
                  base={base}
                  save={save}
                  subscribers={tab === 'Subscribers'}
                />
              )}
              {tab === 'Monitors' && (
                <Monitors
                  components={components.rows}
                  items={monitors.rows}
                  intervals={org.intervals}
                  save={save}
                  refresh={refresh}
                />
              )}
              {['Incidents', 'Maintenance'].includes(tab) && (
                <Operations
                  reviews={org.notifications}
                  page={page}
                  components={components.rows}
                  save={save}
                  maintenance={tab === 'Maintenance'}
                />
              )}
              {['Appearance', 'Settings'].includes(tab) && (
                <Settings page={page} base={base} save={save} appearance={tab === 'Appearance'} />
              )}
            </div>
          </>
        )}
      </fieldset>
    </>
  );
}
export default function Status() {
  const { user } = useOutletContext();
  const allowed = user.entitlements?.features?.status_pages === true && user.entitlements.access?.v1 === true;
  const { rows, error } = useList(allowed ? 'workspaces' : null);
  const [orgId, setOrg] = useState('');
  if (!allowed) return <Navigate to="/dashboard" replace />;
  const org = rows?.find((o) => o.id === orgId) ?? rows?.[0];
  return (
    <div className="wp-status">
      <div className="line bar">
        <h1>Status pages</h1>
        {org && (
          <label>
            Organization
            <select value={org.id} onChange={(e) => setOrg(e.target.value)}>
              {rows.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {o.role}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {org ? (
        <Workspace key={org.id} org={org} />
      ) : (
        <p>{error ? 'Status unavailable.' : rows ? 'No eligible organizations.' : 'Loading organizations…'}</p>
      )}
    </div>
  );
}
