"use client";

import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Sender = { id: string; phone_number?: string | null; display_name?: string | null; status?: string | null; created_at?: string };

export default function Home() {
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [session,setSession]=useState<any>(null);
  const [senders,setSenders]=useState<Sender[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  useEffect(()=>{
    if(!supabase) return;
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next));
    return ()=>subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    if(!supabase || !session) return;
    supabase.from("whatsapp_senders").select("id,phone_number,display_name,status,created_at").order("created_at",{ascending:false}).limit(100)
      .then(({data,error})=>{ if(error) setError("לא ניתן לטעון מספרים: "+error.message); else setSenders((data||[]) as Sender[]); });
  },[session]);

  async function signIn(e:FormEvent){
    e.preventDefault(); setLoading(true); setError("");
    if(!supabase){setError("חסרות הגדרות Supabase בשרת. יש להגדיר משתני סביבה ב־Vercel.");setLoading(false);return;}
    const {error}=await supabase.auth.signInWithPassword({email,password});
    if(error) setError(error.message);
    setLoading(false);
  }
  async function signOut(){if(supabase) await supabase.auth.signOut();setSenders([]);}

  if(!session) return <main className="login-wrap"><section className="login-card"><div className="brand-mark">WA</div><p className="eyebrow">BUSINESS CONTROL CENTER</p><h1>ניהול חשבונות WhatsApp</h1><p className="muted">כניסה מאובטחת למערכת הניהול הפרטית</p><form onSubmit={signIn}><label>כתובת אימייל<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="admin@company.com"/></label><label>סיסמה<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="••••••••••"/></label><button disabled={loading}>{loading?"מתחבר...":"כניסה למערכת"}</button></form>{error&&<p className="error">{error}</p>}<p className="footnote">ההרשמה הציבורית אינה זמינה. משתמשים מנוהלים דרך Supabase Auth.</p></section></main>;

  return <main className="dashboard"><header className="topbar"><div><div className="brand-inline">WA <span>MANAGER</span></div><small>מרכז בקרה לחשבונות WhatsApp Business</small></div><div className="user-actions"><span>{session.user?.email}</span><button className="secondary" onClick={signOut}>התנתקות</button></div></header><section className="welcome"><div><p className="eyebrow">OVERVIEW</p><h1>לוח הבקרה</h1><p className="muted">ניהול מרוכז של מספרי WhatsApp והפעילות העסקית.</p></div><div className="status-pill"><i/> המערכת פעילה</div></section><section className="stats"><article><span>מספרים מחוברים</span><strong>{senders.length}</strong><small>רשומות במערכת</small></article><article><span>קמפיינים</span><strong>—</strong><small>מודול בתהליך פיתוח</small></article><article><span>הודעות</span><strong>—</strong><small>מודול בתהליך פיתוח</small></article></section><section className="panel"><div className="panel-head"><div><h2>חשבונות WhatsApp</h2><p className="muted">מספרים הרשומים בארגון</p></div><span className="count">{senders.length} רשומות</span></div>{error&&<p className="error">{error}</p>}{senders.length===0?<div className="empty"><div className="empty-icon">＋</div><h3>עדיין אין מספרים במערכת</h3><p>חיבור מספרים דרך Meta Embedded Signup יתווסף בשלב הבא.</p></div>:<div className="table-wrap"><table><thead><tr><th>שם</th><th>מספר טלפון</th><th>סטטוס</th></tr></thead><tbody>{senders.map(s=><tr key={s.id}><td>{s.display_name||"—"}</td><td dir="ltr">{s.phone_number||"—"}</td><td><span className="tag">{s.status||"לא ידוע"}</span></td></tr>)}</tbody></table></div>}</section><p className="disclaimer">גרסת בסיס: חיבור Meta, אימות מספרים, שליחת הודעות וניהול קמפיינים עדיין אינם פעילים.</p></main>;
}
