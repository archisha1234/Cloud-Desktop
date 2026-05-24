import { useState, useEffect } from 'react';
import { io } from 'socket.io-client';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:3000';
const socket = io(API_URL);

const APPS = [
  { id: 'gedit', name: 'Text Editor', icon: '📝', desc: 'Gedit — Linux text editor' },
  { id: 'firefox', name: 'Browser', icon: '🌐', desc: 'Google Chrome browser' },
  { id: 'terminal', name: 'Terminal', icon: '💻', desc: 'Linux bash terminal' }
];

function App() {
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState(null);
  const [pendingUrl, setPendingUrl] = useState(null); // Instantly stores URL but waits for container to be ready
  const [containerId, setContainerId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingDots, setLoadingDots] = useState('');
  const [selectedApp, setSelectedApp] = useState('gedit');
  const [error, setError] = useState(null);
  const [containerStatus, setContainerStatus] = useState('idle');
  const [darkMode, setDarkMode] = useState(true);
  const [showSessions, setShowSessions] = useState(false);
  const [sessions, setSessions] = useState([]);

  // Theme Config
  const bg = darkMode ? '#0f0f0f' : '#f3f4f6';
  const card = darkMode ? '#1f1f1f' : '#ffffff';
  const text = darkMode ? '#ffffff' : '#111827';
  const subtext = darkMode ? '#9ca3af' : '#6b7280';
  const border = darkMode ? '#374151' : '#e5e7eb';
  const input = darkMode ? '#2a2a2a' : '#f9fafb';

  // Listen to container status from Socket.io
  useEffect(() => {
    socket.on('container:status', (data) => {
      setContainerStatus(data.status);
    });
    return () => socket.off('container:status');
  }, []);

  // Sync iframe trigger with true 'running' status from WebSocket
  useEffect(() => {
    if (containerStatus === 'running' && pendingUrl) {
      setUrl(pendingUrl);
      setLoading(false);
    } else if (containerStatus === 'stopped' || containerStatus === 'error') {
      setLoading(false);
      setUrl(null);
    }
  }, [containerStatus, pendingUrl]);

  // Loading dots animation logic
  useEffect(() => {
    if (!loading) return;
    const interval = setInterval(() => {
      setLoadingDots(d => d.length >= 3 ? '' : d + '.');
    }, 500);
    return () => clearInterval(interval);
  }, [loading]);

  const fetchSessions = async () => {
    try {
      const res = await fetch(`${API_URL}/sessions`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      setSessions(data);
      setShowSessions(true);
    } catch (e) {
      console.error("Failed to fetch sessions", e);
    }
  };

  const statusColor = {
    idle: '#6b7280', starting: '#f59e0b', running: '#22c55e',
    stopping: '#f59e0b', stopped: '#6b7280', error: '#ef4444'
  };

  const login = async () => {
    setError(null);
    try {
      const res = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: email, password })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      localStorage.setItem('token', data.token);
      setToken(data.token);
    } catch (e) { setError(e.message); }
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null); setUrl(null); setPendingUrl(null);
    setContainerId(null); setContainerStatus('idle');
    setShowSessions(false);
  };

  const start = async () => {
    setLoading(true); setError(null); setUrl(null);
    try {
      const res = await fetch(`${API_URL}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ app: selectedApp })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      
      setContainerId(data.containerId);
      setPendingUrl(data.url); // Save the URL, useEffect handles the dynamic loading now
    } catch (e) { 
      setError(e.message); 
      setLoading(false);
    }
  };

  const stop = async () => {
    try {
      await fetch(`${API_URL}/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ containerId })
      });
    } catch (e) { console.error(e); }
    setUrl(null); setPendingUrl(null); setContainerId(null); setContainerStatus('idle');
  };

  // Auth Layout (Login Screen)
  if (!token) return (
    <div style={{ fontFamily: 'Inter, sans-serif', display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: bg, color: text }}>
      <div style={{ background: card, padding: '2.5rem', borderRadius: '16px', width: '360px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)', border: `1px solid ${border}` }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>☁️</div>
          <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700 }}>Cloud Desktop</h2>
          <p style={{ color: subtext, margin: '0.5rem 0 0', fontSize: '14px' }}>Run Linux apps in your browser</p>
        </div>
        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px 12px', marginBottom: '16px', color: '#ef4444', fontSize: '14px' }}>
            ❌ {error}
          </div>
        )}
        <input placeholder="Email address" value={email} onChange={e => setEmail(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && login()}
          style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: `1px solid ${border}`, background: input, color: text, boxSizing: 'border-box', fontSize: '14px', outline: 'none' }} />
        <input placeholder="Password" type="password" value={password} onChange={e => setPassword(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && login()}
          style={{ width: '100%', padding: '12px', marginBottom: '20px', borderRadius: '8px', border: `1px solid ${border}`, background: input, color: text, boxSizing: 'border-box', fontSize: '14px', outline: 'none' }} />
        <button onClick={login}
          style={{ width: '100%', padding: '12px', background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '15px', fontWeight: 600 }}>
          Sign In →
        </button>
        <p style={{ textAlign: 'center', color: subtext, fontSize: '12px', marginTop: '1rem' }}>
          Demo: admin@clouddesktop.com / password123
        </p>
      </div>
    </div>
  );

  // Main Dashboard Layout
  return (
    <div style={{ fontFamily: 'Inter, sans-serif', minHeight: '100vh', background: bg, color: text }}>
      {/* Navbar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 2rem', borderBottom: `1px solid ${border}`, background: card }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '1.5rem' }}>☁️</span>
          <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>Cloud Desktop</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ background: statusColor[containerStatus], color: 'white', padding: '4px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, textTransform: 'capitalize' }}>
            ● {containerStatus}
          </span>
          <button onClick={fetchSessions}
            style={{ padding: '6px 14px', background: 'transparent', color: text, border: `1px solid ${border}`, borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}>
            📋 History
          </button>
          <button onClick={() => setDarkMode(!darkMode)}
            style={{ padding: '6px 14px', background: 'transparent', color: text, border: `1px solid ${border}`, borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}>
            {darkMode ? '☀️ Light' : '🌙 Dark'}
          </button>
          <button onClick={logout}
            style={{ padding: '6px 14px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}>
            Logout
          </button>
        </div>
      </div>

      <div style={{ padding: '2rem', maxWidth: '1000px', margin: '0 auto' }}>
        {/* Session History Modal */}
        {showSessions && (
          <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '12px', padding: '1.5rem', marginBottom: '2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0 }}>📋 Session History</h3>
              <button onClick={() => setShowSessions(false)}
                style={{ background: 'transparent', border: 'none', color: text, cursor: 'pointer', fontSize: '18px' }}>✕</button>
            </div>
            {sessions.length === 0 ? (
              <p style={{ color: subtext }}>No sessions yet.</p>
            ) : (
              sessions.map((s, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: `1px solid ${border}`, fontSize: '14px' }}>
                  <span>{s.app === 'firefox' ? '🌐' : s.app === 'terminal' ? '💻' : '📝'} {s.app}</span>
                  <span style={{ color: subtext }}>{new Date(s.startTime).toLocaleString()}</span>
                  <span style={{ color: s.endTime ? '#22c55e' : '#f59e0b' }}>{s.endTime ? 'Completed' : 'Active'}</span>
                </div>
              ))
            )}
          </div>
        )}

        {/* Dynamic Panel: Selection or IFrame stream */}
        {!url ? (
          <>
            <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
              <h2 style={{ fontSize: '1.8rem', fontWeight: 700, margin: '0 0 0.5rem' }}>Launch an App</h2>
              <p style={{ color: subtext, margin: 0 }}>Select an application and run it live in your browser</p>
            </div>

            {/* App Selection Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
              {APPS.map(app => (
                <div key={app.id} onClick={() => !loading && setSelectedApp(app.id)}
                  style={{
                    background: selectedApp === app.id ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : card,
                    border: selectedApp === app.id ? '2px solid #6366f1' : `2px solid ${border}`,
                    borderRadius: '12px', padding: '1.5rem', cursor: loading ? 'not-allowed' : 'pointer', textAlign: 'center',
                    transition: 'all 0.2s', color: selectedApp === app.id ? 'white' : text
                  }}>
                  <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>{app.icon}</div>
                  <div style={{ fontWeight: 600, fontSize: '1rem' }}>{app.name}</div>
                  <div style={{ fontSize: '12px', opacity: 0.7, marginTop: '4px' }}>{app.desc}</div>
                </div>
              ))}
            </div>

            {error && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px 12px', marginBottom: '16px', color: '#ef4444', fontSize: '14px', textAlign: 'center' }}>
                ❌ {error}
              </div>
            )}

            {/* Launch Action */}
            <div style={{ textAlign: 'center' }}>
              <button onClick={start} disabled={loading}
                style={{
                  padding: '14px 48px', background: loading ? '#4f46e5' : 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                  color: 'white', border: 'none', borderRadius: '12px', cursor: loading ? 'not-allowed' : 'pointer',
                  fontSize: '16px', fontWeight: 600, opacity: loading ? 0.8 : 1
                }}>
                {loading ? `⏳ Launching${loadingDots}` : '🚀 Launch App'}
              </button>
              {loading && (
                <p style={{ color: subtext, fontSize: '13px', marginTop: '0.5rem' }}>
                  Starting Linux container & launching streaming protocols ({containerStatus})...
                </p>
              )}
            </div>
          </>
        ) : (
          /* Live VNC Streaming Frame */
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0 }}>
                {APPS.find(a => a.id === selectedApp)?.icon} {APPS.find(a => a.id === selectedApp)?.name} — Live Container
              </h3>
              <button onClick={stop}
                style={{ padding: '8px 24px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}>
                ⏹ Stop Session
              </button>
            </div>
            <iframe src={url} width="100%" height="720" title="Cloud Desktop Live Stream"
              style={{ border: `2px solid #6366f1`, borderRadius: '12px', display: 'block', background: '#000' }} />
          </div>
        )}
      </div>
    </div>
  );
}

export default App;