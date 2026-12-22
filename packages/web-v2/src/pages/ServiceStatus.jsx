import { useEffect, useState } from 'react';
import { Navigate, useOutletContext } from 'react-router-dom';
import { nextIncidentState, statusFields, statusLink } from '@webpulse/utilities';
import { apiRequest } from '../utils/api';
import Icon from '../components/ui/Icon';
import './ServiceStatus.css';

const load = async (endpoint, signal) => (await apiRequest('/status/' + endpoint, { signal })).data;

// A keyed read never renders a previous tenant or page while the next request is in flight.
function Read({ path, children }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    load(path, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData({ path, value });
      })
      .catch(() => {
        if (!controller.signal.aborted) setData({ path, failed: true });
      });
    return () => controller.abort();
  }, [path]);
  if (data?.path !== path) return <p>Loading…</p>;
  if (data.failed) return <p role="alert">Could not read this resource. Reload to retry.</p>;
  return children(data.value);
}

function Editor({ send, path, record, defaults, submit, children }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send(path, record ? 'PATCH' : 'POST', { ...defaults, ...statusFields(new FormData(event.currentTarget)) });
      }}
    >
      <div className="obs-fields">{children}</div>
      <button className="accent">{submit}</button>
    </form>
  );
}
function Visibility({ initial = false, title = 'Visibility' }) {
  return (
    <label>
      {title}
      <select name="visible" defaultValue={String(initial)}>
        <option value="false">Private</option>
        <option value="true">Public</option>
      </select>
    </label>
  );
}
function Remove({ send, path, label }) {
  return (
    <button
      onClick={() => {
        if (confirm(label + '? This action cannot be undone.')) send(path, 'DELETE');
      }}
    >
      {label}
    </button>
  );
}
function Components({ send, components, base }) {
  const edit = (item) => (
    <Editor
      record={item}
      send={send}
      submit={item ? 'Save component' : 'Add component'}
      path={item ? 'components/' + item.id : base + '/components'}
    >
      <label>
        Component name
        <input name="name" required maxLength={100} defaultValue={item?.name} />
      </label>
      <label>
        Order
        <input type="number" name="position" min="0" max="10000" required defaultValue={item?.position ?? 0} />
      </label>
      <Visibility initial={item?.visible} />
    </Editor>
  );
  return (
    <>
      <p>Choose the services to show publicly. Lower numbers appear first.</p>
      {edit()}
      {components.map((item) => (
        <details key={item.id}>
          <summary>
            {item.name} · {item.visible ? 'Public' : 'Private'}
          </summary>
          {edit(item)}
          <Remove send={send} label="Delete component" path={'components/' + item.id} />
        </details>
      ))}
    </>
  );
}
function History({ id }) {
  const [cursor, move] = useState('');
  const path = 'monitors/' + id + '/checks?limit=10' + (cursor ? '&cursor=' + cursor : '');
  return (
    <Read path={path}>
      {(checks) => (
        <div className="obs-results">
          <h3>Recent checks</h3>
          {checks.items.length === 0 && <p>No observations yet.</p>}
          {checks.items.map((c) => (
            <p key={c.id}>
              {new Date(c.scheduled_at).toUTCString()} · {c.outcome} · {c.http_code ?? '—'} ·{' '}
              {c.latency_ms === null ? '—' : c.latency_ms + ' ms'} {c.maintenance ? '· Maintenance' : ''}
              {c.regions && (
                <span>
                  {' '}
                  · Primary {c.regions.primary} · Peer {c.regions.peer}
                </span>
              )}
            </p>
          ))}
          {cursor && <button onClick={() => move('')}>Latest checks</button>}
          {checks.next_cursor && <button onClick={() => move(checks.next_cursor)}>Older checks</button>}
        </div>
      )}
    </Read>
  );
}
function Probes({ monitors, org, send, components, refresh }) {
  const edit = (m) => (
    <Editor
      path={m ? 'monitors/' + m.id : 'monitors'}
      record={m}
      send={send}
      submit={m ? 'Save monitor' : 'Add monitor'}
    >
      {!m && (
        <label>
          Component
          <select name="componentId" required>
            {components.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="span">
        Target URL
        <input
          type="url"
          name="targetUrl"
          placeholder="https://api.example.com/health"
          defaultValue={m?.target_url}
          required
        />
      </label>
      <label>
        Interval
        <select name="intervalSeconds" defaultValue={m?.interval_seconds}>
          {org.intervals.map((n) => (
            <option key={n} value={n}>
              {n} seconds
            </option>
          ))}
        </select>
      </label>
      <label>
        Expected code
        <input
          type="number"
          name="expectedCode"
          required
          min="100"
          max="599"
          defaultValue={m?.expected_code ?? 200}
        />
      </label>
      <label>
        Timeout (ms)
        <input
          type="number"
          name="timeoutMs"
          required
          min="500"
          max="10000"
          defaultValue={m?.timeout_ms ?? 5000}
        />
      </label>
      <label>
        Failures to open
        <input
          type="number"
          name="failureThreshold"
          required
          min="2"
          max="20"
          defaultValue={m?.failure_threshold ?? 3}
        />
      </label>
      <label>
        Checks to recover
        <input
          type="number"
          name="recoveryThreshold"
          required
          min="2"
          max="20"
          defaultValue={m?.recovery_threshold ?? 2}
        />
      </label>
    </Editor>
  );
  return (
    <>
      <p>
        Use an HTTP or HTTPS address without credentials, custom ports or query parameters. Target changes require
        fresh DNS verification.
      </p>
      {!components.length ? (
        <p>Add a component first.</p>
      ) : org.intervals.length ? (
        edit()
      ) : (
        <p>Monitoring unavailable.</p>
      )}
      {monitors.map((m) => (
        <article key={m.id}>
          <h3>
            {components.find((c) => c.id === m.component_id)?.name} · {m.verification}
          </h3>
          <code>{m.target_url}</code>
          {m.challenge && (
            <div className="obs-results">
              <p>Publish this DNS TXT record by {new Date(m.challenge_expires_at).toUTCString()}.</p>
              <code>_webpulse-status.{new URL(m.target_url).hostname}</code>
              <code>webpulse-status={m.challenge}</code>
            </div>
          )}
          <div className="obs-buttons">
            <button onClick={refresh}>Refresh verification</button>
            <button
              onClick={() =>
                confirm('Suspend checks and replace the TXT challenge?') &&
                send('monitors/' + m.id + '/verify', 'POST')
              }
            >
              Renew challenge
            </button>
          </div>
          <History id={m.id} />
          <details>
            <summary>Edit monitor</summary>
            {edit(m)}
            <Remove send={send} path={'monitors/' + m.id} label="Delete monitor and history" />
          </details>
        </article>
      ))}
    </>
  );
}
function EventEditor({ item, service, maintenance = false }) {
  const { send, base, components, page } = service;
  const path = maintenance
    ? item
      ? 'maintenance/' + item.id
      : base + '/maintenance'
    : item
      ? 'incidents/' + item.id
      : 'incidents';
  return (
    <Editor
      send={send}
      path={path}
      defaults={path === 'incidents' ? { pageId: page.id } : {}}
      record={item}
      submit={maintenance ? (item ? 'Save window' : 'Schedule window') : item ? 'Save incident' : 'Open incident'}
    >
      <label>
        {maintenance ? 'Window title' : 'Incident title'}
        <input maxLength={160} required name="title" defaultValue={item?.title} />
      </label>
      {maintenance ? (
        <>
          <label>
            Starts (UTC)
            <input type="datetime-local" name="startsAt" required defaultValue={item?.starts_at.slice(0, 16)} />
          </label>
          <label>
            Ends (UTC)
            <input type="datetime-local" name="endsAt" required defaultValue={item?.ends_at.slice(0, 16)} />
          </label>
        </>
      ) : (
        <label>
          Severity
          <select name="severity" defaultValue={item?.severity}>
            <option>minor</option>
            <option>major</option>
            <option>critical</option>
          </select>
        </label>
      )}
      <Visibility initial={item?.visible} />
      <label className="span">
        Affected components
        <select name="componentIds" multiple required defaultValue={item?.component_ids ?? []}>
          {components.map((c) => (
            <option value={c.id} key={c.id}>
              {c.name}
              {!c.visible ? ' · Private' : ''}
            </option>
          ))}
        </select>
      </label>
    </Editor>
  );
}
function Events({ service, maintenance }) {
  const { send, base, components } = service;
  if (!components.length) return <p>Add a component first.</p>;
  return (
    <>
      <p>
        Events appear only when the page, event and every affected component are public. Internal notes stay
        private.
      </p>
      <EventEditor service={service} maintenance={maintenance} />
      <Read path={base + (maintenance ? '/maintenance' : '/incidents')}>
        {(items) =>
          items.map((item) => {
            if (maintenance)
              return (
                <article key={item.id}>
                  <h3>
                    {item.title} · {item.visible ? 'Public' : 'Private'}
                  </h3>
                  <p>
                    {new Date(item.starts_at).toUTCString()} – {new Date(item.ends_at).toUTCString()}
                  </p>
                  <details>
                    <summary>Edit maintenance</summary>
                    <EventEditor item={item} service={service} maintenance />
                  </details>
                  <Remove send={send} label="Cancel window" path={'maintenance/' + item.id} />
                </article>
              );
            const path = 'incidents/' + item.id;
            const next = nextIncidentState(item.state);
            return (
              <article key={item.id}>
                <h3>
                  {item.title} · {item.state}
                </h3>
                <p>
                  {item.severity} · {item.visible ? 'Public' : 'Private'} ·{' '}
                  {new Date(item.started_at).toUTCString()}{' '}
                  {item.resolved_at && ' – ' + new Date(item.resolved_at).toUTCString()}
                </p>
                {next && <button onClick={() => send(path, 'PATCH', { state: next })}>Mark {next}</button>}
                <Read path={path}>
                  {(full) => (
                    <>
                      <details>
                        <summary>Edit incident</summary>
                        <EventEditor service={service} item={full} />
                      </details>
                      {full.updates.map((u) => (
                        <div className="obs-results" key={u.sequence}>
                          <time>{new Date(u.created_at).toUTCString()}</time>
                          {u.message && (
                            <p>
                              {u.visible ? 'Public' : 'Private'} · {u.message}
                            </p>
                          )}
                          {u.internal_note && <p>Internal · {u.internal_note}</p>}
                        </div>
                      ))}
                      <Editor send={send} path={path + '/updates'} submit="Post update">
                        <label>
                          Update message
                          <textarea name="message" maxLength={2000} />
                        </label>
                        <label>
                          Internal note
                          <textarea name="internalNote" maxLength={2000} />
                        </label>
                        <Visibility title="Update visibility" />
                      </Editor>
                      {service.reviews && full.resolved_at && (
                        <Editor send={send} path={path + '/postmortems'} submit="Save postmortem">
                          <label>
                            Postmortem
                            <textarea
                              required
                              name="message"
                              maxLength={1900}
                              defaultValue={full.updates
                                .filter((u) => u.postmortem)
                                .at(-1)
                                ?.message.slice(13)}
                            />
                          </label>
                          <Visibility title="Postmortem visibility" />
                        </Editor>
                      )}
                    </>
                  )}
                </Read>
              </article>
            );
          })
        }
      </Read>
    </>
  );
}
function DeliveryPanel({ base, page, section, send, hooks }) {
  const [start, change] = useState(0);
  const contacts = section === 'Subscribers';
  return (
    <>
      {contacts ? (
        <>
          <p>Confirmation is required for every address. Disabling delivery cancels pending mail.</p>
          <button
            className="accent"
            onClick={() => send(base + '/subscriptions', 'PATCH', { enabled: !page.subscriptions })}
          >
            {page.subscriptions ? 'Disable subscriptions' : 'Enable subscriptions'}
          </button>
        </>
      ) : (
        <p>Reconcile uncertain results using the provider’s delivery ID.</p>
      )}
      {contacts && hooks && (
        <details>
          <summary>Add a webhook</summary>
          <Editor send={send} path="webhooks" defaults={{ pageId: page.id }} submit="Add webhook">
            <label>
              HTTPS endpoint
              <input type="url" required name="url" />
            </label>
            <label>
              Signing key (64 hex characters)
              <input required type="password" autoComplete="new-password" name="secret" pattern="[a-f0-9]{64}" />
            </label>
          </Editor>
        </details>
      )}
      <Read path={base + '/' + section.toLowerCase() + '?offset=' + start}>
        {(list) => (
          <>
            {!list.length && <p>No records yet.</p>}
            {list.slice(0, 50).map((entry) => (
              <article key={entry.id}>
                <h3>
                  {entry.masked} · {entry.channel}
                </h3>
                {contacts && hooks && entry.challenge && !entry.verified_at && (
                  <>
                    <code>
                      _webpulse-status.{entry.masked} TXT webpulse-status={entry.challenge}
                    </code>
                    <button onClick={() => send('webhooks/' + entry.id + '/verify', 'POST')}>
                      Verify webhook
                    </button>
                  </>
                )}
                {contacts ? (
                  <>
                    <p>{entry.verified_at ? 'Confirmed' : 'Pending'}</p>
                    <Remove send={send} path={'subscribers/' + entry.id} label="Remove subscriber" />
                  </>
                ) : (
                  <>
                    <p>
                      {entry.kind} · {entry.state} · {entry.attempts} attempts
                    </p>
                    <time>{new Date(entry.created_at).toLocaleString()}</time>
                    {entry.state === 'review' && (
                      <div className="obs-fields">
                        <code>{entry.id}</code>
                        {['delivered', 'failed'].map((result) => (
                          <button
                            key={result}
                            onClick={() =>
                              confirm('Record ' + result + '?') &&
                              send('notifications/' + entry.id + '/review', 'POST', {
                                accepted: result === 'delivered',
                              })
                            }
                          >
                            Mark {result}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </article>
            ))}
            {start > 0 && <button onClick={() => change(start - 50)}>Previous 50</button>}
            {list.length > 50 && <button onClick={() => change(start + 50)}>Next 50</button>}
          </>
        )}
      </Read>
    </>
  );
}
function Panel({ page, org, send, section, refresh, manager }) {
  const base = 'pages/' + page.id;
  if (manager && org.notifications && ['Subscribers', 'Notifications'].includes(section))
    return (
      <DeliveryPanel key={section} hooks={org.webhooks} base={base} page={page} send={send} section={section} />
    );
  if (section === 'Appearance')
    return (
      <Editor send={send} path={base} record={page} submit="Save appearance">
        <label>
          Display name
          <input name="name" required maxLength={100} defaultValue={page.name} />
        </label>
        <label>
          Logo initials
          <input name="monogram" pattern="[a-zA-Z0-9]*" maxLength={3} defaultValue={page.monogram ?? ''} />
        </label>
        <label>
          Logo color
          <input name="color" type="color" defaultValue={page.color ?? '#212121'} />
        </label>
      </Editor>
    );
  if (section === 'Settings')
    return (
      <>
        <p>Changing the page slug retires the old URL. Archiving withdraws the page and stops its monitors.</p>
        <Editor send={send} path={base} record={page} submit="Save settings">
          <label>
            Page slug
            <input name="slug" required maxLength={63} defaultValue={page.slug} />
          </label>
        </Editor>
        <Remove send={send} label="Archive page" path={base} />
      </>
    );
  return (
    <Read path={base + '/components'}>
      {(components) => {
        if (section === 'Components') return <Components components={components} base={base} send={send} />;
        if (section === 'Incidents' || section === 'Maintenance')
          return (
            <Events
              service={{ page, base, components, send, reviews: org.notifications }}
              maintenance={section === 'Maintenance'}
            />
          );
        const overview = (monitors) => (
          <>
            <p>
              {page.published ? 'Visible content is public.' : 'Only organization members can view this draft.'}
            </p>
            <div className="obs-metrics">
              {[
                ['Components', components.length],
                ['Public', components.filter((c) => c.visible).length],
                ...(manager
                  ? [
                      ['Monitors', monitors.length],
                      ['Verified', monitors.filter((m) => m.verification === 'verified').length],
                    ]
                  : []),
              ].map(([key, n]) => (
                <div key={key}>
                  {key}
                  <strong>{n}</strong>
                </div>
              ))}
            </div>
            {components.map((c) => (
              <p key={c.id}>
                {c.name} · {c.visible ? 'Public' : 'Private'}
              </p>
            ))}
          </>
        );
        if (!manager) return overview([]);
        return (
          <Read path={base + '/monitors'}>
            {(monitors) =>
              section === 'Overview' ? (
                overview(monitors)
              ) : (
                <Probes {...{ monitors, org, send, components, refresh }} />
              )
            }
          </Read>
        );
      }}
    </Read>
  );
}
function Portfolio({ org }) {
  const [selected, select] = useState('');
  const [section, go] = useState('Overview');
  const [generation, set] = useState(0);
  const [feedback, show] = useState('');
  const [waiting, wait] = useState(false);
  const refresh = () => set((n) => n + 1);
  const manager = org.role === 'owner' || org.role === 'admin';
  function choose(id) {
    select(id);
    go('Overview');
    show('');
  }
  async function send(path, method, body) {
    if (waiting) return;
    wait(true);
    show('');
    try {
      const { data } = await apiRequest('/status/' + path, { method, body: body && JSON.stringify(body) });
      if (path === 'pages') choose(data.id);
      if (path === 'pages/' + selected && method === 'DELETE') choose('');
      refresh();
      show('Saved');
    } catch (err) {
      show(err.status === 409 ? 'Conflict. Check the slug, limits and linked records.' : err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset disabled={waiting}>
      <div role="status">{feedback}</div>
      <Read key={generation} path={'pages?organizationId=' + org.id}>
        {(pages) => {
          const page = pages.find((p) => p.id === selected);
          const link = page && statusLink(import.meta.env.VITE_STATUS_WEB_ORIGIN, page.slug);
          return !page ? (
            <>
              <h2>Organization overview</h2>
              <div className="obs-list">
                {pages.map((p) => (
                  <button key={p.id} onClick={() => choose(p.id)}>
                    <strong>{p.name}</strong>
                    <code>/p/{p.slug}</code>
                    {p.published ? 'Published' : 'Draft'}
                  </button>
                ))}
              </div>
              {!pages.length && <p>No status pages yet.</p>}
              {manager && (
                <section>
                  <h2>Create a private page</h2>
                  <Editor send={send} path="pages" defaults={{ organizationId: org.id }} submit="Create draft">
                    <label>
                      Page name
                      <input name="name" maxLength={100} required />
                    </label>
                    <label>
                      Page slug
                      <input name="slug" placeholder="service-health" maxLength={63} required />
                    </label>
                  </Editor>
                </section>
              )}
            </>
          ) : (
            <>
              <div className="obs-buttons">
                <button onClick={() => choose('')}>← All pages</button>
                <h2>{page.name}</h2>
                <span>{page.published ? 'Published' : 'Draft'}</span>
                {page.published && link ? (
                  <a href={link} target="_blank" rel="noreferrer">
                    View public page ↗
                  </a>
                ) : (
                  <code>/p/{page.slug}</code>
                )}
                {manager && (
                  <button
                    className="accent"
                    onClick={() =>
                      confirm(page.published ? 'Withdraw this page?' : 'Publish visible content?') &&
                      send('pages/' + page.id + (page.published ? '/unpublish' : '/publish'), 'POST')
                    }
                  >
                    {page.published ? 'Withdraw' : 'Publish'}
                  </button>
                )}
              </div>
              <div className="obs-layout">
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
                    ].map((key) => (
                      <button
                        key={key}
                        aria-pressed={key === section}
                        onClick={() => {
                          go(key);
                          show('');
                        }}
                      >
                        {key}
                      </button>
                    ))}
                  </nav>
                )}
                <section>
                  <h2>{section}</h2>
                  <Panel key={section} {...{ page, org, send, section, refresh, manager }} />
                </section>
              </div>
            </>
          );
        }}
      </Read>
    </fieldset>
  );
}
export default function ServiceStatus() {
  const { user } = useOutletContext();
  const [orgId, change] = useState('');
  if (!user.entitlements?.features?.status_pages || !user.entitlements.access?.v2_beta)
    return <Navigate replace to="/dashboard" />;
  return (
    <div className="obs-status">
      <Read path="workspaces">
        {(orgs) => {
          const current = orgs.find((o) => o.id === orgId) || orgs[0];
          return (
            <>
              <div className="obs-buttons">
                <Icon name="activity" size={20} />
                <h1>Status pages</h1>
                {current && (
                  <label>
                    Organization
                    <select value={current.id} onChange={(e) => change(e.target.value)}>
                      {orgs.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} · {o.role}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {current ? <Portfolio key={current.id} org={current} /> : <p>No eligible organizations.</p>}
            </>
          );
        }}
      </Read>
    </div>
  );
}
