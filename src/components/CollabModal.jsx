import React, { useEffect, useState } from 'react';
import { Copy, Check, Crown, Lock, LogOut, ShieldCheck, Users, X, Radio } from 'lucide-react';

export function CollabModal({
  open,
  onClose,
  collabRoom,
  clientId,
  userName,
  onChangeUserName,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleControl
}) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lanIp, setLanIp] = useState('');

  useEffect(() => {
    if (!open) return;
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      fetch('/api/network-info')
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.lanIps) && d.lanIps.length > 0) {
            setLanIp(d.lanIps[0]);
          }
        })
        .catch(() => {});
    }
  }, [open]);

  if (!open) return null;

  const shareOrigin =
    lanIp && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? `${window.location.protocol}//${lanIp}${window.location.port ? `:${window.location.port}` : ''}`
      : window.location.origin;

  const shareUrl = collabRoom
    ? `${shareOrigin}${window.location.pathname}?room=${collabRoom.id}`
    : '';

  const isHost = collabRoom && collabRoom.hostId === clientId;
  const canControl =
    collabRoom && (isHost || collabRoom.allowedControllers?.includes(clientId));

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCreate = async () => {
    setBusy(true);
    try {
      await onCreateRoom();
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setBusy(true);
    try {
      await onJoinRoom(code);
      setJoinCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={20} className="accent-text" />
            <h3>Collab Play</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <p className="muted-text" style={{ margin: 0, fontSize: '0.86rem' }}>
          Zero-delay WebSocket sync across desktop, laptop, tablet, and phone. Only the room
          creator (and authorized devices) can control playback.
        </p>

        <label className="collab-field">
          <span>Your Name</span>
          <input
            type="text"
            value={userName}
            onChange={(e) => onChangeUserName(e.target.value)}
            placeholder="Listener name"
            maxLength={24}
          />
        </label>

        {collabRoom ? (
          <div className="collab-active-box">
            <div className="collab-code-row">
              <div>
                <div className="collab-label">Room Code</div>
                <div className="collab-code">{collabRoom.id}</div>
              </div>
              <div className="collab-listeners">
                <Radio size={14} className="accent-text" />
                <span>{collabRoom.listeners} synced</span>
              </div>
            </div>

            <div className="collab-role-banner">
              {isHost ? (
                <>
                  <Crown size={15} className="accent-text" />
                  <span>You are the Host (Full Control)</span>
                </>
              ) : canControl ? (
                <>
                  <ShieldCheck size={15} style={{ color: '#00e5ff' }} />
                  <span>Host granted you playback control</span>
                </>
              ) : (
                <>
                  <Lock size={15} />
                  <span>Listener mode — synced to {collabRoom.hostName}</span>
                </>
              )}
            </div>

            {Array.isArray(collabRoom.participants) && collabRoom.participants.length > 0 && (
              <div className="collab-participants">
                <div className="collab-label">Connected Devices</div>
                {collabRoom.participants.map((p) => (
                  <div key={p.clientId} className="collab-participant-row">
                    <div className="collab-participant-info">
                      <span>
                        {p.name}
                        {p.clientId === clientId ? ' (You)' : ''}
                      </span>
                      {p.isHost && <span className="collab-badge">Host</span>}
                      {!p.isHost && p.canControl && (
                        <span className="collab-badge collab-badge--cyan">Controller</span>
                      )}
                    </div>
                    {isHost && !p.isHost && (
                      <button
                        type="button"
                        className={`queue-chip ${p.canControl ? 'is-active' : ''}`}
                        onClick={() => onToggleControl(p.clientId, !p.canControl)}
                      >
                        {p.canControl ? 'Revoke' : 'Give Control'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="collab-share-row">
              <input type="text" readOnly value={shareUrl} aria-label="Share URL" />
              <button type="button" className="btn-secondary" onClick={copyLink}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={onLeaveRoom}
            >
              <LogOut size={16} /> Leave Collab Room
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleCreate}
              disabled={busy}
            >
              <Users size={16} /> Start a Collab Room
            </button>

            <div className="collab-divider">
              <span>or join with code</span>
            </div>

            <form onSubmit={handleJoin} className="modal-create-form">
              <input
                type="text"
                placeholder="Enter 6-letter code..."
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={8}
              />
              <button type="submit" className="btn-secondary" disabled={busy || !joinCode.trim()}>
                Join
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
