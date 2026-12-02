import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { buildWorld, countAt, fullAt, isError, sampleRefresh, type ClubTimeline } from "../sim/engine";
import { addRecord, loadSettings, type Club, type Settings } from "../sim/settings";

// ── 연습 한 판(세션). 진짜 새로고침(F5)을 해도 이어지도록 sessionStorage 에 둔다.
type Attempt = { t: number; club: string; result: string; ok: boolean };
type Session = {
  openAt: number; // 서버 기준 오픈 순간 (Date.now() 값)
  timelines: Record<string, ClubTimeline>;
  mine: Record<string, { at: number; rank: number; answers: Record<number, string> }>;
  attempts: Attempt[];
  loads: number[];
  post: string;
  saved: boolean;
};
const SKEY = "riro-sim-session-v2";
const SCROLL_KEY = "riro-sim-scroll";

function clockMs(str: string) {
  const [h = 0, m = 0, sec = 0] = str.split(":").map(Number);
  return ((h * 60 + m) * 60 + sec) * 1000;
}
function newSession(s: Settings): Session {
  let openAt = Date.now() + s.countdown * 1000;
  if (s.openMode === "clock") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    openAt = d.getTime() + clockMs(s.openClock) + s.clockOffset * 1000;
    if (openAt < Date.now() - 10 * 60_000) openAt += 86400_000;
  }
  const first = [...s.clubs].sort((a, b) => b.pop - a.pop)[0];
  return { openAt, timelines: buildWorld(s).timelines, mine: {}, attempts: [], loads: [], post: first.id, saved: false };
}
function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SKEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
function clock(ms: number, tenth = false) {
  const d = ((ms % 86400_000) + 86400_000) % 86400_000;
  const base = `${pad(d / 3600_000)}:${pad((d / 60_000) % 60)}:${pad((d / 1000) % 60)}`;
  return tenth ? `${base}.${String(Math.floor(d % 1000)).padStart(3, "0")}` : base;
}
const sec = (ms: number) => `${ms >= 0 ? "+" : "−"}${(Math.abs(ms) / 1000).toFixed(3)}초`;

type Dialog =
  | { kind: "alert"; text: string; after?: () => void }
  | { kind: "confirm"; text: string; onOk: () => void }
  | { kind: "captcha"; code: string; onOk: () => void };

export default function Practice() {
  const [s] = useState(loadSettings);
  const navigate = useNavigate();
  const [sess, setSess] = useState<Session>(() => {
    const old = readSession();
    const valid = old && s.clubs.every((c) => old.timelines[c.id]) && old.timelines && s.clubs.some((c) => c.id === old.post);
    return valid ? old! : newSession(s);
  });
  useEffect(() => sessionStorage.setItem(SKEY, JSON.stringify(sess)), [sess]);

  const now = useCallback(() => Date.now() - sess.openAt, [sess.openAt]);
  const [phase, setPhase] = useState<{ kind: "loading" } | { kind: "error" } | { kind: "page"; servedAt: number }>({ kind: "loading" });
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [pending, setPending] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [summary, setSummary] = useState(false);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const loadTimer = useRef<number | undefined>(undefined);
  const nativeOk = useRef(s.nativeDialogs);


  // 페이지 한 번 불러오기 (새로고침 · 글 이동 · 제출 후)
  // 실제 리로스쿨처럼 새로고침해도 스크롤 위치가 남는다. 다른 글로 옮길 때만 맨 위로.
  const scrollReady = useRef(false);
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    const onScroll = () => {
      if (scrollReady.current) sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const load = useCallback((toTop = false) => {
    window.clearTimeout(loadTimer.current);
    scrollReady.current = false;
    if (toTop) sessionStorage.setItem(SCROLL_KEY, "0");
    const t0 = Date.now() - sess.openAt;
    setPhase({ kind: "loading" });
    setAnswers({});
    setSess((p) => ({ ...p, loads: [...p.loads, t0] }));
    const delay = sampleRefresh(s, t0);
    loadTimer.current = window.setTimeout(() => {
      const served = t0 + delay / 2;
      const err = isError(s, served);
      setPhase(err ? { kind: "error" } : { kind: "page", servedAt: served });
      if (!err) requestAnimationFrame(() => {
        window.scrollTo(0, Number(sessionStorage.getItem(SCROLL_KEY)) || 0);
        scrollReady.current = true;
      });
    }, delay);
  }, [s, sess.openAt]);

  useEffect(() => {
    load();
    return () => window.clearTimeout(loadTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sess.openAt]);

  useEffect(() => {
    if (!s.autoRefresh) return;
    const iv = setInterval(() => !dialog && !pending && load(), s.autoRefresh * 1000);
    return () => clearInterval(iv);
  }, [s.autoRefresh, load, dialog, pending]);

  // 브라우저 진짜 알림창. 막혀 있으면(미리보기 안 등) 비슷하게 생긴 창으로 대신한다.
  const showAlert = (text: string, after?: () => void) => {
    if (nativeOk.current) {
      const t0 = performance.now();
      window.alert(text);
      if (performance.now() - t0 > 30) return after?.();
      nativeOk.current = false;
    }
    setDialog({ kind: "alert", text, after });
  };
  const flash = (text: string) => setToast({ text, key: Date.now() });
  const showConfirm = (text: string, onOk: () => void) => {
    if (nativeOk.current) {
      const t0 = performance.now();
      const r = window.confirm(text);
      if (r) return onOk();
      if (performance.now() - t0 > 30) return;
      nativeOk.current = false;
    }
    setDialog({ kind: "confirm", text, onOk });
  };

  const club = s.clubs.find((c) => c.id === sess.post) ?? s.clubs[0];

  const send = (c: Club) => {
    const tClick = now();
    const delay = sampleRefresh({ ...s, refreshMin: s.applyDelay * 0.6, refreshMax: s.applyDelay * 1.4 }, tClick);
    const arrive = tClick + delay / 2;
    setPending(true);
    window.setTimeout(() => {
      setPending(false);
      let text: string;
      let ok = false;
      const taken = countAt(sess.timelines[c.id], arrive);
      const mine = sess.mine;
      if (arrive < 0) text = "지금은 신청 기간이 아닙니다.";
      else if (isError(s, arrive)) text = "접속자가 많아 처리하지 못했습니다.\n잠시 후 다시 시도해 주세요.";
      else if (mine[c.id]) text = "이미 제출하였습니다.";
      else if (Object.keys(mine).length >= s.maxApply) text = `최대 ${s.maxApply}개까지만 신청할 수 있습니다.`;
      else if (taken >= c.cap) text = `선착순(${c.cap}/${c.cap}명) 마감되었습니다.`;
      else {
        ok = true;
        text = "정상적으로 제출되었습니다.";
      }
      const sent = answers;
      setSess((p) => ({
        ...p,
        mine: ok ? { ...p.mine, [c.id]: { at: arrive, rank: taken + 1, answers: sent } } : p.mine,
        attempts: [...p.attempts, { t: arrive, club: c.name, result: text.split("\n")[0], ok }],
      }));
      if (ok) {
        setPhase({ kind: "page", servedAt: arrive });
        flash(text);
      } else window.setTimeout(() => showAlert(text), 0);
    }, delay);
  };

  const submit = (c: Club) => {
    if (pending) return;
    const filled = Object.values(answers).filter((v) => v && v.trim()).length;
    if (filled === 0) return showAlert("제출할 내용이 없습니다.");
    for (let i = 0; i < s.questions; i++) {
      if (!answers[i] || !answers[i].trim()) return showAlert(`${i + 1}번 문항은 필수 입력 항목입니다.`);
    }
    if (s.captcha) setDialog({ kind: "captcha", code: String(Math.floor(1000 + Math.random() * 9000)), onOk: () => send(c) });
    else send(c);
  };

  const remove = (c: Club) =>
    showConfirm("삭제하시겠습니까?", () => {
      setSess((p) => {
        const { [c.id]: _gone, ...rest } = p.mine;
        return { ...p, mine: rest, attempts: [...p.attempts, { t: now(), club: c.name, result: "제출 삭제", ok: false }] };
      });
      setAnswers({});
      flash("정상적으로 삭제되었습니다.");
    });

  const restart = () => {
    const ns = newSession(s);
    sessionStorage.setItem(SCROLL_KEY, "0");
    sessionStorage.setItem(SKEY, JSON.stringify(ns));
    setSummary(false);
    setSess(ns);
  };

  const finish = () => {
    if (!sess.saved && sess.attempts.length) {
      const okEntry = Object.entries(sess.mine)[0];
      const firstTry = sess.attempts.find((a) => a.t >= 0) ?? sess.attempts[0];
      const target = okEntry ? s.clubs.find((c) => c.id === okEntry[0]) : s.clubs.find((c) => c.name === firstTry?.club);
      addRecord({
        at: Date.now(),
        heat: s.heat,
        club: target?.name ?? "-",
        ok: !!okEntry,
        reactMs: okEntry ? okEntry[1].at : firstTry ? firstTry.t : null,
        rank: okEntry ? okEntry[1].rank : null,
        cap: target?.cap ?? 0,
        fullAtMs: target ? fullAt(sess.timelines[target.id], target.cap) : null,
        note: okEntry ? "성공" : firstTry?.result ?? "",
      });
      setSess((p) => ({ ...p, saved: true }));
    }
    setSummary(true);
  };

  const shownCount = (c: Club, at: number) => {
    if (at < 0) return 0;
    const m = sess.mine[c.id] && sess.mine[c.id].at <= at ? 1 : 0;
    return Math.min(c.cap, Math.max(0, countAt(sess.timelines[c.id], at) + m));
  };

  return (
    <div className="riro min-w-[1280px] min-h-dvh bg-white text-[#212529]" style={{ cursor: pending ? "wait" : undefined }}>
      <Sidebar s={s} />
      <div className="ml-[235px] pb-28">
        {phase.kind === "loading" && <div className="h-dvh" />}
        {phase.kind === "error" && <ErrorPage />}
        {phase.kind === "page" && (
          <div className="mx-auto w-[860px] pt-[88px]">
            <PostView
              s={s}
              club={club}
              servedAt={phase.servedAt}
              count={shownCount(club, phase.servedAt)}
              done={!!sess.mine[club.id] && sess.mine[club.id].at <= phase.servedAt}
              answers={sess.mine[club.id] && sess.mine[club.id].at <= phase.servedAt ? { ...sess.mine[club.id].answers, ...answers } : answers}
              onEdit={() => flash("정상적으로 수정되었습니다.")}
              onDelete={() => remove(club)}
              setAnswer={(i, v) => setAnswers((a) => ({ ...a, [i]: v }))}
              pending={pending}
              onSubmit={() => submit(club)}
              openAt={sess.openAt}
            />
            <PostList
              s={s}
              current={club.id}
              servedAt={phase.servedAt}
              count={shownCount}
              mine={sess.mine}
              onOpen={(id) => {
                setSess((p) => ({ ...p, post: id }));
                load(true);
              }}
            />
            <div className="mt-20 mb-10 flex justify-center items-center gap-2 font-bold text-[18px]">
              <Emblem /> {s.schoolName}
            </div>
          </div>
        )}
      </div>
      <BottomBar />
      {toast && <Toast key={toast.key} text={toast.text} onDone={() => setToast(null)} />}
      <Hud s={s} openAt={sess.openAt} onRestart={restart} onFinish={finish} />

      {dialog && (
        <FakeDialog
          dialog={dialog}
          onClose={(ok) => {
            const d = dialog;
            setDialog(null);
            if (d.kind === "alert") d.after?.();
            if (d.kind !== "alert" && ok) d.onOk();
          }}
        />
      )}
      {summary && (
        <Summary s={s} sess={sess} onClose={() => setSummary(false)} onAgain={restart} onSettings={() => navigate("/")} />
      )}
    </div>
  );
}

// ── 왼쪽 메뉴
function Emblem() {
  return (
    <span className="inline-grid place-items-center w-[30px] h-[30px] bg-[#1f2a37] text-white text-[13px] font-black leading-none" aria-hidden>
      ⌂
    </span>
  );
}
function Sidebar({ s }: { s: Settings }) {
  const subs = ["가정통신문", "설문조사", "급식신청", "특별실/상담 예약", "개인별 공지", "등록금 영수증", "학사일정", "결석신고서/체험학습"];
  const arrows = new Set(["특별실/상담 예약", "개인별 공지"]);
  const menus = ["원격학습지원", "활동보고서", "진로상담", "성적조회", "방과후학교", "이동수업출석부", "자기주도학습", "동아리"];
  return (
    <aside className="absolute left-0 top-0 w-[235px] bg-white shadow-[2px_0_8px_rgba(0,0,0,.12)] z-20 text-[13px]">
      <div className="px-[30px] pt-5 pb-4 flex items-center gap-2 text-[24px] font-extrabold tracking-[-0.02em]">
        <Emblem />
        <span>{s.schoolName}</span>
      </div>
      <div className="mx-[10px] border border-[#dee2e6] rounded bg-[#f8f9fa]">
        <div className="flex justify-between items-center px-3 pt-3 pb-2 text-[13px]">
          <span>
            {s.studentName} <span className="text-[#0091ea]">재학생</span>
          </span>
          <span className="text-[#868e96] underline text-[12px]">로그아웃</span>
        </div>
        <div className="flex justify-around pb-2 text-[#666] text-[13px]">
          <span>👤</span>
          <span>🪪</span>
          <span className="relative">
            🔔<span className="absolute -right-2 -top-1 bg-[#ff5d5d] text-white text-[9px] rounded-full w-3.5 h-3.5 grid place-items-center">2</span>
          </span>
        </div>
      </div>
      <div className="mx-[10px] mt-1.5 grid grid-cols-2 border border-[#dee2e6] rounded text-[12px] text-[#555]">
        <span className="py-2 text-center border-r border-[#dee2e6]">리로포털</span>
        <span className="py-2 text-center">리로공지</span>
      </div>
      <div className="mt-3 border-t border-[#e9ecef]">
        <div className="flex items-center justify-between px-5 py-3 text-[#0091ea] font-bold text-[14px]">
          <span>⎗ 알림신청</span>
          <span className="text-[#999]">︿</span>
        </div>
        {subs.map((m) => (
          <div key={m} className={`flex justify-between pl-[38px] pr-4 py-[6px] text-[12.5px] ${m === "설문조사" ? "bg-[#d3e5f2]" : ""}`}>
            {m}
            {arrows.has(m) && <span className="text-[#555] text-[10px]">▼</span>}
          </div>
        ))}
      </div>
      <div className="border-t border-[#e9ecef] pb-2">
        {menus.map((m) => (
          <div key={m} className="flex justify-between px-5 py-[9px] text-[14px] text-[#333]">
            <span>▭ {m}</span>
            <span className="text-[#555] text-[10px]">▼</span>
          </div>
        ))}
      </div>
    </aside>
  );
}

// ── 글 보기 + 입력양식
function PostView(props: {
  s: Settings;
  club: Club;
  servedAt: number;
  count: number;
  done: boolean;
  answers: Record<number, string>;
  setAnswer: (i: number, v: string) => void;
  pending: boolean;
  onSubmit: () => void;
  onEdit: () => void;
  onDelete: () => void;
  openAt: number;
}) {
  const { s, club, servedAt, count, done, answers, setAnswer, pending, onSubmit, onEdit, onDelete, openAt } = props;
  const open = servedAt >= 0;
  const d = new Date(openAt);
  const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const e = new Date(openAt + 86400_000);
  const md2 = `${pad(e.getMonth() + 1)}-${pad(e.getDate())}`;
  const [hh, mm, ss] = s.openClock.split(":");
  const reg = new Date(openAt - 2 * 86400_000);
  const regStr = `${reg.getFullYear()}-${pad(reg.getMonth() + 1)}-${pad(reg.getDate())} 09:33:37`;
  const views = 300 + Math.floor((club.pop * 211 + Math.max(0, servedAt) / 40) % 2000);
  const short = club.name.replace(/\s*(신청|예약)$/, "");
  const qs = [
    { q: `${short} 신청합니까?`, opts: ["예"] },
    { q: "행사 중 촬영한 사진·영상을 홍보에 활용하는 것에 동의합니까?", opts: ["예", "아니오"] },
    { q: "비상 연락처(휴대폰 번호)를 입력해 주세요.", opts: null },
  ].slice(0, s.questions);

  return (
    <section className="tbl-font">
      <div className="flex justify-end gap-1.5 mb-1.5 text-[18px] text-[#333]" aria-hidden>
        <span>⊕</span>
        <span>⊖</span>
      </div>
      <div className="flex items-center justify-between gap-3 px-2.5 py-[15px] border-t-2 border-[#666] border-b border-b-[#888]">
        <div className="flex items-center gap-1 text-[18px] font-semibold leading-6">
          <Status open={open} />
          <span className="ml-1">{club.name}</span>
        </div>
        <div className="flex gap-1.5 whitespace-nowrap text-[14px]">
          <strong className="text-[#3b4248]">작성자</strong>
          <span className="text-[#868e96]">{club.teacher}</span>
          <span className="text-[#ccc]">|</span>
          <strong className="text-[#3b4248]">조회</strong>
          <span className="text-[#868e96]">{views}</span>
          <span className="text-[#ccc]">|</span>
          <strong className="text-[#3b4248]">등록일</strong>
          <span className="text-[#868e96]">{regStr}</span>
        </div>
      </div>
      <table className="w-full text-[14px] border-b border-[#ccc]">
        <tbody>
          <tr className="border-b border-[#e3e6ea]">
            <th className="w-[95px] bg-[#e8f2fa] font-medium py-2.5">대상</th>
            <td className="px-2.5 text-[#555]">재학생</td>
          </tr>
          <tr>
            <th className="bg-[#e8f2fa] font-medium py-2.5">학급</th>
            <td className="px-2.5 py-2 text-[#555] leading-[1.6]">101,102,103,104,105,106,107,108,109,110,201,202,203,204,205,206,207,208,209,210,301,302,303,304,305,306,307,308,309,310</td>
          </tr>
        </tbody>
      </table>
      <div className="px-2.5 py-8 text-[14px] leading-[2] text-[#444] whitespace-pre-line">{s.eventTitle}</div>

      <h3 className="mt-2 h-[55px] leading-[55px] text-center text-[18px] font-medium tracking-[10px] bg-[#eff1f4] border-2 border-b-0 border-[#666] rounded-t-[5px]">입력양식</h3>
      <div className="border-2 border-[#666] rounded-b-[5px] text-[14px]">
        <table className="w-full">
          <tbody>
            <tr className="h-[47px]">
              <th className="w-[175px] bg-[#f0f2f4] font-medium border-r border-b border-[#aaa]">신청 기간</th>
              <td className="text-center border-r border-b border-[#aaa] text-[13px]">
                {md} {hh}시{mm}분{ss}초 ~ {md2} {hh}시{mm}분{ss}초
              </td>
              <th className="w-[92px] bg-[#f0f2f4] font-medium border-r border-b border-[#aaa]">신청 인원</th>
              <td className="w-[92px] text-center border-b border-[#aaa] text-[13px] tabular-nums">
                {count}/{club.cap}명
              </td>
            </tr>
            <tr>
              <th className="bg-[#f0f2f4] font-medium border-r border-b border-[#aaa] py-1.5">신청자</th>
              <td colSpan={3} className="px-1.5 border-b border-[#aaa] text-[13px]">
                이름 : {s.studentName}&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;학번 : {s.studentId}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="pt-5 text-center font-bold text-[13px] text-[blue]">※ 재학생만 제출할 수 있으며, 학부모님은 확인만 가능합니다.</p>
        <div className="pl-[30px] pr-10 pb-6">
          {qs.map((q, i) => (
            <div key={i} className="flex mt-[30px]">
              <b className="text-[36px] text-[#666] leading-[1.1] p-[5px] mr-5 w-[62px]">{pad(i + 1)}</b>
              <div className="flex-1 leading-[30px]">
                <div className="border-b border-dashed border-[#aaa] pt-[15px] pb-2.5 px-[5px] mb-2.5 relative">
                  <span className="absolute -left-[13px] top-[14px] text-[red] text-[20px] leading-none">＊</span>
                  {q.q}
                </div>
                {q.opts ? (
                  q.opts.map((o) => (
                    <label key={o} className="flex items-center gap-1.5 cursor-pointer w-fit text-[13px]">
                      <input type="radio" name={`q${i}`} disabled={!open} checked={answers[i] === o} onChange={() => setAnswer(i, o)} className="w-[13px] h-[13px]" />
                      {o}
                    </label>
                  ))
                ) : (
                  <input
                    aria-label={q.q}
                    value={answers[i] ?? ""}
                    disabled={!open}
                    onChange={(ev) => setAnswer(i, ev.target.value)}
                    className="w-full border border-[#ced4da] rounded px-2 h-9"
                  />
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="pb-16 pt-6 flex justify-center">
          {done ? (
            <div className="flex gap-2.5">
              <RdButton icon="✎" onClick={onEdit}>수정하기</RdButton>
              <RdButton icon="🗑" onClick={onDelete}>삭제하기</RdButton>
              <RdButton icon="⎙" onClick={() => window.print()}>인쇄하기</RdButton>
            </div>
          ) : !open ? (
            <p className="text-[16px] font-medium text-[#333]">* 지금은 신청 기간이 아닙니다.</p>
          ) : (
            <RdButton icon="⇪" onClick={onSubmit} disabled={pending}>제출하기</RdButton>
          )}
        </div>
      </div>
      <div className="mt-14 border-t-2 border-[#666]" />
      <div className="flex justify-center mt-7">
        <span className="px-2.5 py-1.5 border border-[#ced4da] rounded text-[13px] text-[#999]">목록</span>
      </div>
    </section>
  );
}

function RdButton({ icon, children, onClick, disabled }: { icon: string; children: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 h-9 min-w-14 px-2 rounded bg-[#495057] text-[#f5f5fa] text-[16px] hover:bg-[#3d434a] disabled:opacity-80"
    >
      <span aria-hidden className="text-[14px] grayscale brightness-[3]">{icon}</span>
      {children}
    </button>
  );
}

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const a = window.setTimeout(() => setOut(true), 1300);
    const b = window.setTimeout(onDone, 1700);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center pointer-events-none" role="status">
      <div className={`bg-black/70 text-white text-[17px] px-9 py-5 rounded-xl transition-opacity duration-400 ${out ? "opacity-0" : "opacity-100"}`}>{text}</div>
    </div>
  );
}

function Status({ open }: { open: boolean }) {
  return open ? (
    <span className="inline-flex items-center h-[22px] px-2 rounded-[3px] text-[14px] bg-[#00bcd4] text-white font-normal">제출</span>
  ) : (
    <span className="inline-flex items-center h-[22px] px-2 rounded-[3px] text-[14px] bg-[#f0f2f4] text-[#5e666e] font-normal">마감</span>
  );
}

// ── 아래 글 목록
const fillers = [
  ["학생 만족도 조사", 224],
  ["2학기 방과후학교 수요 조사", 31],
  ["학교폭력 예방 교육 만족도 조사(1학년)", 268],
  ["도서관 희망 도서 신청", 57],
  ["진로 체험의 날 프로그램 선택", 412],
  ["교복 물려주기 행사 참여 신청", 19],
  ["학부모 상담 주간 시간 신청", 128],
  ["체육대회 종목 참가 신청", 340],
  ["독서 골든벨 참가 신청", 46],
  ["2학기 급식 만족도 조사", 503],
] as const;

function PostList({ s, current, servedAt, count, mine, onOpen }: {
  s: Settings;
  current: string;
  servedAt: number;
  count: (c: Club, at: number) => number;
  mine: Session["mine"];
  onOpen: (id: string) => void;
}) {
  const open = servedAt >= 0;
  const top = 450;
  return (
    <table className="tbl-font w-full mt-9 text-[14px] text-center">
      <thead>
        <tr className="bg-[#f8f8f8] border-y border-[#848484] text-[15px]">
          <th className="py-3 w-14 font-bold">번호<span className="text-[#ff5d5d] text-[10px]">↑</span></th>
          <th className="w-12 font-bold">구분</th>
          <th className="w-14 font-bold">대상</th>
          <th className="font-bold">글제목</th>
          <th className="w-12 font-bold">파일</th>
          <th className="w-16 font-bold">작성자</th>
          <th className="w-14 font-bold">조회</th>
          <th className="w-24 font-bold">날짜</th>
        </tr>
      </thead>
      <tbody>
        {s.clubs.map((c, i) => {
          const n = count(c, servedAt);
          const full = n >= c.cap;
          const me = mine[c.id] && mine[c.id].at <= servedAt;
          return (
            <tr key={c.id} className="border-b border-[#ddd] h-[38px]">
              <td>{top - i}</td>
              <td><Status open={open} /></td>
              <td>재학생</td>
              <td className="text-left pl-6 py-1.5">
                <button onClick={() => onOpen(c.id)} className={`text-left hover:underline ${c.id === current ? "text-[#0091ea]" : ""}`}>
                  {c.name}[<span style={{ color: full ? "#ff5d5d" : undefined }}>{n}</span>/{c.cap}]
                  {me && <span className="ml-1 text-[#1c7ed6] font-bold" title="제출 완료">✓</span>}
                </button>
              </td>
              <td>-</td>
              <td>{c.teacher}</td>
              <td>{300 + ((c.pop * 211) % 1500)}</td>
              <td>2026-11-30</td>
            </tr>
          );
        })}
        {fillers.map(([title, n], i) => (
          <tr key={title} className="border-b border-[#ddd] h-[38px] text-[#333]">
            <td>{top - s.clubs.length - i}</td>
            <td><Status open={false} /></td>
            <td>재학생</td>
            <td className="text-left pl-6">{title}[{n}]</td>
            <td>-</td>
            <td>교사</td>
            <td>{(n * 3 + 17) % 900}</td>
            <td>2026-11-{pad(25 - i)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BottomBar() {
  return (
    <div className="fixed left-0 bottom-0 w-full z-30 bg-[#d3e5f2] border-t border-[#adb5bd] text-[13px]" aria-hidden>
      <div className="ml-[235px] flex justify-center">
        <div className="w-[860px] py-3 flex justify-between items-center text-[#868e96]">
          <div className="flex items-center gap-1.5">
            <span className="px-2">미리보기</span>
            <span className="bg-white border border-[#ced4da] rounded px-2 h-8 w-20 flex items-center justify-between text-[#333]">제목 <span>⌄</span></span>
            <span className="bg-white border border-[#ced4da] rounded px-2 h-8 w-44 flex items-center justify-between">검색어를 입력하세요. <span className="text-[#333]">⌕</span></span>
          </div>
          <div className="flex items-center gap-2.5 text-[#333]">
            <span>‹</span>
            <span className="bg-[#1c7ed6] text-white w-5 h-5 grid place-items-center text-[12px]">1</span>
            {[2, 3, 4, 5].map((n) => <span key={n}>{n}</span>)}
            <span>›</span>
            <span className="ml-2 bg-white border border-[#ced4da] rounded px-2 h-7 w-12 flex items-center text-[#999]">1</span>
            <span className="ml-1">전체 <span className="text-[#1c7ed6]">456</span>건</span>
            <span className="ml-2 bg-white border border-[#ced4da] rounded px-2 h-7 flex items-center text-[#999]">고정풀기</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorPage() {
  return (
    <div className="h-dvh grid place-items-center text-center px-6">
      <div>
        <h1 className="text-[28px] font-bold text-[#333]">503 Service Temporarily Unavailable</h1>
        <hr className="my-4" />
        <p className="text-[#666]">현재 접속자가 많아 페이지를 표시할 수 없습니다. 잠시 후 새로고침(F5) 해 주세요.</p>
      </div>
    </div>
  );
}

// ── 연습용 시계 (실제 화면에는 없음)
function Hud({ s, openAt, onRestart, onFinish }: { s: Settings; openAt: number; onRestart: () => void; onFinish: () => void }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      setTick((x) => x + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const t = Date.now() - openAt;
  const local = clockMs(s.openClock) + t + s.clockOffset * 1000;
  return (
    <div className="fixed top-3 right-3 z-40 flex items-center gap-3 bg-[#20252c]/90 text-white rounded-lg pl-4 pr-2 py-2 shadow-lg text-[13px]">
      {s.showHud && (
        <>
          <div className="leading-tight">
            <div className="text-[10px] text-[#8b97a5]">내 컴퓨터 시계</div>
            <div className="tabular-nums text-[17px] font-semibold">{clock(local, true)}</div>
          </div>
          <div className="leading-tight text-[#c9d2dc]">
            <div className="text-[10px] text-[#8b97a5]">{s.openClock} 오픈</div>
            {t < 0 ? <b className="text-[#ffd166] tabular-nums">{(-t / 1000).toFixed(3)}초 남음</b> : <b className="text-[#7ee2a8]">열림</b>}
          </div>
        </>
      )}
      <Link to="/" className="px-2.5 py-1.5 rounded bg-[#39424e] hover:bg-[#4a5563]">설정</Link>
      <button onClick={onRestart} className="px-2.5 py-1.5 rounded bg-[#39424e] hover:bg-[#4a5563]">다시</button>
      <button onClick={onFinish} className="px-2.5 py-1.5 rounded bg-[#ffd166] text-[#20252c] font-semibold">결과</button>
    </div>
  );
}

// ── 브라우저 알림창 대신 (진짜 알림창이 막힌 곳에서만)
function FakeDialog({ dialog, onClose }: { dialog: Dialog; onClose: (ok: boolean) => void }) {
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus();
    if (dialog.kind === "captcha") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") { e.preventDefault(); onClose(true); }
      if (e.key === "Escape") { e.preventDefault(); onClose(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, onClose]);

  if (dialog.kind === "captcha") {
    return (
      <div className="fixed inset-0 z-50 bg-black/30 grid place-items-center">
        <form
          className="bg-white w-80 rounded-lg shadow-xl p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (code === dialog.code) onClose(true);
            else { setWrong(true); setCode(""); }
          }}
        >
          <p className="font-semibold mb-2">자동입력 방지 숫자를 입력하세요</p>
          <div className="select-none text-center text-3xl font-black tracking-[0.4em] py-3 bg-[repeating-linear-gradient(45deg,#eef,#eef_4px,#dde_4px,#dde_8px)] text-[#334] -skew-x-6">{dialog.code}</div>
          <label htmlFor="cap" className="sr-only">자동입력 방지 숫자</label>
          <input id="cap" autoFocus inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} className="mt-3 w-full border border-[#ccc] px-2 py-2 text-center text-lg tabular-nums" />
          {wrong && <p className="text-[#d6336c] text-[12px] mt-1">숫자가 달라요. 다시 입력해 주세요.</p>}
          <div className="mt-3 flex gap-2 justify-end">
            <button type="button" onClick={() => onClose(false)} className="px-3 py-1.5 border border-[#ccc] rounded">취소</button>
            <button type="submit" className="px-3 py-1.5 bg-[#495057] text-white rounded">확인</button>
          </div>
        </form>
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-50 flex justify-center items-start pt-4">
      <div role="dialog" className="bg-white w-[440px] rounded-lg shadow-[0_4px_24px_rgba(0,0,0,.3)] p-5 border border-[#ddd]">
        <p className="text-[14px] text-[#222] mb-3">{location.protocol === "file:" ? "이 페이지 내용:" : "riroschool.kr의 메시지"}</p>
        <p className="whitespace-pre-line text-[13px] text-[#333] mb-5">{dialog.text}</p>
        <div className="flex justify-end gap-2">
          {dialog.kind === "confirm" && (
            <button onClick={() => onClose(false)} className="px-5 py-1.5 rounded-full border border-[#c6cbd1] text-[#1a5fd0] hover:bg-[#f1f5fb]">취소</button>
          )}
          <button ref={okRef} onClick={() => onClose(true)} className="px-5 py-1.5 rounded-full bg-[#1a5fd0] text-white hover:bg-[#164fae]">확인</button>
        </div>
      </div>
    </div>
  );
}

function Summary({ s, sess, onClose, onAgain, onSettings }: {
  s: Settings;
  sess: Session;
  onClose: () => void;
  onAgain: () => void;
  onSettings: () => void;
}) {
  const ok = Object.entries(sess.mine);
  const firstAfterOpen = sess.loads.find((r) => r >= 0);
  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-3">
      <div className="bg-white w-[560px] max-h-[90dvh] overflow-auto rounded-xl p-6 text-[14px]" style={{ wordBreak: "keep-all" }}>
        <h2 className="text-xl font-bold tracking-tight">
          {ok.length ? `${s.clubs.find((c) => c.id === ok[0][0])?.name} 성공!` : sess.attempts.length ? "이번엔 놓쳤어요" : "아직 제출하지 않았어요"}
        </h2>
        {ok.map(([id, m]) => {
          const c = s.clubs.find((x) => x.id === id)!;
          return (
            <p key={id} className="mt-1 text-[#444]">
              오픈 후 <b className="tabular-nums">{(m.at / 1000).toFixed(3)}초</b>에 도착해서 {c.cap}명 중 <b>{m.rank}번째</b>로 들어갔어요.
            </p>
          );
        })}
        <dl className="mt-4 grid grid-cols-2 gap-2 text-[13px]">
          <div className="bg-[#f3f5f8] rounded p-2"><dt className="text-[#777]">새로고침·페이지 이동</dt><dd className="font-semibold">{sess.loads.length}번</dd></div>
          <div className="bg-[#f3f5f8] rounded p-2"><dt className="text-[#777]">오픈 후 첫 새로고침</dt><dd className="font-semibold tabular-nums">{firstAfterOpen != null ? sec(firstAfterOpen) : "-"}</dd></div>
        </dl>
        {sess.attempts.length > 0 && (
          <>
            <h3 className="mt-4 font-semibold">내 제출 기록</h3>
            <ul className="mt-1 text-[13px] divide-y divide-[#eee]">
              {sess.attempts.map((a, i) => (
                <li key={i} className="py-1.5 flex gap-2">
                  <span className="tabular-nums w-24 shrink-0 text-[#666]">{sec(a.t)}</span>
                  <span className="flex-1 truncate">{a.club}</span>
                  <span className={a.ok ? "text-[#1b64da] font-semibold" : "text-[#d6336c]"}>{a.result}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <h3 className="mt-4 font-semibold">글별 마감 시점</h3>
        <ul className="mt-1 text-[13px] divide-y divide-[#eee]">
          {s.clubs.map((c) => {
            const tl = sess.timelines[c.id];
            const f = fullAt(tl, c.cap);
            return (
              <li key={c.id} className="py-1.5 flex gap-2">
                <span className="flex-1 truncate">{c.name}</span>
                <span className="tabular-nums text-[#555]">{f != null ? `오픈 후 ${(f / 1000).toFixed(3)}초` : `안 참 (${tl.fills.length}/${c.cap})`}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-5 flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 rounded border border-[#ccc]">화면으로 돌아가기</button>
          <button onClick={onSettings} className="px-4 py-2 rounded border border-[#ccc]">설정 바꾸기</button>
          <button onClick={onAgain} className="px-4 py-2 rounded bg-[#1b64da] text-white font-semibold">한 번 더</button>
        </div>
      </div>
    </div>
  );
}
