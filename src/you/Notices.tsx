// DuoSages Web — Notices (NotificationsScreen.kt): what we've told you about your payments,
// your plan, or a reply from support. Anything critical and unread is lifted to the top.

import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { markAllNoticesRead, markNoticeRead, notices as loadNotices, type AppNotice } from "../cloud/support";
import { Muted, Spinner } from "../ui/components/ui";
import { SubPage, when } from "./SubPage";
import y from "./you.module.css";
import s from "./more.module.css";

export default function NoticesPage() {
  const navigate = useNavigate();
  const [list, setList] = useState<AppNotice[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void loadNotices().then((r) => {
      if (!live) return;
      if (r.ok) setList(r.value);
      else setFailed(true);
    });
    return () => void (live = false);
  }, []);

  const unread = (list ?? []).filter((n) => !n.readAt).length;
  const now = () => new Date().toISOString();

  const markAll = () => {
    setList((cur) => cur?.map((n) => (n.readAt ? n : { ...n, readAt: now() })) ?? null);
    void markAllNoticesRead();
  };

  /** Where a notice leads. The web sells nothing, so plan and payment notices go to You. */
  const go = (n: AppNotice) => {
    if (!n.readAt) {
      setList((cur) => cur?.map((x) => (x.id === n.id ? { ...x, readAt: now() } : x)) ?? null);
      void markNoticeRead(n.id);
    }
    const a = n.action;
    if (a.startsWith("support_ticket:")) void navigate({ to: "/you/support/$id", params: { id: a.slice("support_ticket:".length) } });
    else if (a === "support") void navigate({ to: "/you/support", search: {} });
    else if (a === "subscription" || a === "payment_methods" || a === "billing") void navigate({ to: "/you" });
  };

  const urgent = (list ?? []).filter((n) => n.severity === "critical" && !n.readAt);
  const rest = (list ?? []).filter((n) => !urgent.includes(n));

  return (
    <SubPage
      title="Notices"
      right={
        unread > 0 ? (
          <button className={s.topAction} onClick={markAll}>
            Mark all read
          </button>
        ) : undefined
      }
    >
      {list === null && !failed ? (
        <div className={s.center}>
          <Spinner />
        </div>
      ) : failed ? (
        <Muted>Couldn't load your notices. Check your connection and try again.</Muted>
      ) : list && list.length === 0 ? (
        <div className={s.center}>
          <img className="ds-mascot" src="/img/mascot_avatar.webp" alt="" width={120} height={120} />
          <p className={s.emptyTitle}>Nothing to tell you</p>
          <Muted center>Anything about your payments, your plan or a reply from us will appear here.</Muted>
        </div>
      ) : (
        <>
          {urgent.length ? <Group label="Needs you" items={urgent} urgent onOpen={go} /> : null}
          {rest.length ? <Group label="Everything else" items={rest} urgent={false} onOpen={go} /> : null}
        </>
      )}
    </SubPage>
  );
}

function Group(props: { label: string; items: AppNotice[]; urgent: boolean; onOpen: (n: AppNotice) => void }) {
  return (
    <>
      <p className={s.groupLabel}>{props.label}</p>
      <div className={s.group}>
        {props.items.map((n) => {
          const inner = (
            <>
              <span className={s.dotSlot}>{n.readAt ? null : <span className={`${s.dot} ${props.urgent ? s.dotUrgent : ""}`} aria-label="Unread" />}</span>
              <span className={y.rowText}>
                <span className={`${y.rowTitle} ${props.urgent ? s.danger : ""}`}>{n.title}</span>
                <span className={y.rowSub}>{n.body}</span>
                <span className={s.when}>{when(n.createdAt)}</span>
              </span>
            </>
          );
          return n.action || !n.readAt ? (
            <button key={n.id} className={y.row} style={{ alignItems: "flex-start" }} onClick={() => props.onOpen(n)}>
              {inner}
            </button>
          ) : (
            <div key={n.id} className={y.row} style={{ alignItems: "flex-start" }}>
              {inner}
            </div>
          );
        })}
      </div>
    </>
  );
}
