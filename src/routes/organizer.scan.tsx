import { createFileRoute, Link, useHydrated } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import jsQR from 'jsqr';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { admitTicket } from '@/lib/ticketing';

export const Route = createFileRoute('/organizer/scan')({component: Gate});
function Gate() {
  const hydrated = useHydrated();
  const [code,setCode] = useState(''), [camera,setCamera] = useState(false), [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState(''), [error,setError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!camera) return;
    let dead = false, frame = 0, stream: MediaStream | undefined;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
        const video = videoRef.current;
        if (dead || !video) { stream.getTracks().forEach(t=>t.stop()); return; }
        video.srcObject = stream; await video.play();
        if (dead) return;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d',{willReadFrequently:true});
        if (!ctx) throw new Error('Camera unavailable');
        const scan = () => {
          if (dead) return;
          if (video.readyState >= 2 && video.videoWidth) {
            const width = Math.min(640,video.videoWidth), height = Math.max(1,Math.round(video.videoHeight*width/video.videoWidth));
            if (canvas.width !== width || canvas.height !== height) { canvas.width=width; canvas.height=height; }
            ctx.drawImage(video,0,0,width,height);
            const qr = jsQR(ctx.getImageData(0,0,width,height).data,width,height);
            if (qr && /^[A-Za-z0-9_-]{43}$/.test(qr.data)) { setCode(qr.data); setCamera(false); setNotice('Pass captured. Confirm admission below.'); return; }
          }
          frame = requestAnimationFrame(scan);
        };
        frame = requestAnimationFrame(scan);
      } catch { if (!dead) { setCamera(false); setError('Camera unavailable. Paste the admission code instead.'); } }
    }
    void start();
    return () => { dead=true; cancelAnimationFrame(frame); stream?.getTracks().forEach(t=>t.stop()); };
  },[camera]);
  async function submit(e: FormEvent) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError(''); setNotice(''); setCamera(false);
    try { await admitTicket({data:{code:code.trim()}}); setCode(''); setNotice('Admitted. This ticket is now used.'); }
    catch(err) { setError(err instanceof Error ? err.message : 'Admission denied.'); }
    finally { setBusy(false); }
  }
  return <AppShell><div className="mx-auto max-w-xl space-y-5"><Link className="text-sm text-primary underline" to="/organizer">Organizer desk</Link><header><h1 className="font-display text-3xl font-bold">Admission gate</h1><p className="mt-2 text-muted">Scan or paste an attendee’s current pass for a show you created. Confirming admission uses the ticket once.</p></header>
    <Card className="grid gap-4 p-6"><Button variant="outline" disabled={!hydrated || busy} onClick={()=>{setError('');setNotice('');setCamera(!camera);}}>{camera?'Stop camera':'Scan with camera'}</Button>
      {camera && <video ref={videoRef} muted playsInline aria-label="Admission scanner" className="w-full rounded-md"/>}
      <form className="grid gap-4" onSubmit={submit}><label>Admission code<Input required disabled={!hydrated || busy} autoComplete="off" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)} maxLength={43} pattern="[A-Za-z0-9_\-]{43}"/></label><Button disabled={!hydrated || busy}>{busy?'Checking…':'Admit ticket'}</Button></form>
      {notice && <p role="status">{notice}</p>}{error && <p role="alert" className="text-danger">{error}</p>}
    </Card></div></AppShell>;
}
