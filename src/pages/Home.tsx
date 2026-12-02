import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
  clearRecords,
  defaultSettings,
  heatPresets,
  loadRecords,
  loadSettings,
  newClub,
  pickHeat,
  saveSettings,
  type Settings,
} from "../sim/settings";

const heatColor = ["", "#5b8def", "#3fb68b", "#f2a93b", "#f0643c", "#d62f4b"];

export default function Home() {
  const navigate = useNavigate();
  const [s, setS] = useState<Settings>(loadSettings);
  const [records, setRecords] = useState(loadRecords);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));
  useEffect(() => saveSettings(s), [s]);

  const seats = s.clubs.reduce((a, c) => a + c.cap, 0);
  const expected = Math.round((s.students * s.joinRate) / 100);
  const start = () => {
    saveSettings(s);
    sessionStorage.removeItem("riro-sim-session-v1");
    navigate("/practice");
  };

  return (
    <div className="min-h-dvh bg-[#eef0f3] text-[#1d2530]" style={{ wordBreak: "keep-all" }}>
      <header className="bg-[#16202b] text-white">
        <div className="mx-auto max-w-6xl px-4 pt-10 pb-8 sm:pt-14 sm:pb-10 grid gap-8 lg:grid-cols-[1.1fr_1fr] items-end">
          <div>
            <p className="text-[#9fb2c8] text-sm">리로스쿨 선착순 신청 연습실</p>
            <h1 className="mt-2 font-display text-[40px] sm:text-[56px] leading-[1.05] tracking-[-0.02em]">
              18:00:00,<br />그 1초를 연습해요
            </h1>
            <p className="mt-4 text-[#c5d0dc] leading-[1.75] max-w-md">
              축제가 얼마나 인기인지, 서버가 얼마나 버벅이는지 정해 두고 가상의 친구들과 진짜처럼 겨뤄 보세요. 새로고침은 진짜처럼 F5로 해요. 컴퓨터용이에요.
            </p>
          </div>
          <div className="bg-[#1f2b38] rounded-xl p-4 sm:p-5">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold">축제 인기도</span>
              <span className="text-sm" style={{ color: heatColor[s.heat] }}>{heatPresets[s.heat].label}</span>
            </div>
            <div className="mt-3 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="축제 인기도">
              {[1, 2, 3, 4, 5].map((h) => (
                <button
                  key={h}
                  role="radio"
                  aria-checked={s.heat === h}
                  onClick={() => setS((p) => ({ ...p, heat: h, ...pickHeat(h) }))}
                  className="rounded-md py-2.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-white"
                  style={{
                    background: s.heat >= h ? heatColor[h] : "#2c3a4a",
                    color: s.heat >= h ? "#fff" : "#8193a7",
                  }}
                >
                  {heatPresets[h].label}
                </button>
              ))}
            </div>
            <p className="mt-3 text-sm text-[#aebccb]">{heatPresets[s.heat].desc}. 고르면 아래 경쟁·서버 값이 함께 바뀌고, 하나씩 다시 손볼 수 있어요.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button onClick={start} className="px-6 py-3 rounded-lg bg-[#ffd166] text-[#16202b] font-bold text-[16px] hover:bg-[#ffdc85] focus-visible:outline-2 focus-visible:outline-white">
                연습 시작
              </button>
              <span className="text-sm text-[#aebccb]">
                {s.openMode === "clock" ? `${s.openClock} 오픈` : `${s.countdown}초 뒤 오픈`} · 예상 경쟁자 {expected}명 / 자리 {seats}석
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 grid gap-6 lg:grid-cols-2">
        <Group title="경쟁 상대" hint="가상 학생들이 얼마나 많이, 얼마나 빨리 누르는지">
          <Range label="전교생 수" value={s.students} min={20} max={1500} step={10} unit="명" onChange={(v) => set("students", v)} />
          <Range label="참여율" value={s.joinRate} min={5} max={100} unit="%" onChange={(v) => set("joinRate", v)} hint="오픈 시간에 실제로 들어오는 비율" />
          <Range label="경쟁자 평균 반응 속도" value={s.medianReact} min={0.3} max={20} step={0.1} unit="초" onChange={(v) => set("medianReact", v)} hint="오픈 후 절반의 학생이 신청을 마치는 시간" />
          <Range label="반응 속도 편차" value={s.spread} min={0.1} max={1.5} step={0.05} unit="" onChange={(v) => set("spread", v)} hint="클수록 엄청 빠른 애와 느린 애가 섞여요" />
          <Range label="늦게 들어오는 학생" value={s.lateRate} min={0} max={80} unit="%" onChange={(v) => set("lateRate", v)} hint="5초~2분 사이에 뒤늦게 들어와요" />
          <Range label="취소표 (동아리당)" value={s.cancelRate} min={0} max={5} unit="장" onChange={(v) => set("cancelRate", v)} hint="마감 뒤 잠깐 자리가 하나 비었다가 다시 차요" />
          <Toggle label="떨어진 학생이 다른 동아리로 다시 신청" checked={s.retry} onChange={(v) => set("retry", v)} />
        </Group>

        <Group title="서버 상태" hint="새로고침과 신청 버튼이 얼마나 빨리 반응하는지">
          <Range label="새로고침 최소 시간" value={s.refreshMin} min={0} max={3000} step={10} unit="ms" onChange={(v) => set("refreshMin", Math.min(v, s.refreshMax))} />
          <Range label="새로고침 최대 시간" value={s.refreshMax} min={0} max={5000} step={10} unit="ms" onChange={(v) => set("refreshMax", Math.max(v, s.refreshMin))} />
          <Range label="제출 처리 시간" value={s.applyDelay} min={0} max={3000} step={10} unit="ms" onChange={(v) => set("applyDelay", v)} />
          <Range label="오픈 직후 느려지는 배율" value={s.rushFactor} min={1} max={10} step={0.5} unit="배" onChange={(v) => set("rushFactor", v)} />
          <Range label="느려지는 구간" value={s.rushSeconds} min={0} max={60} unit="초" onChange={(v) => set("rushSeconds", v)} hint="오픈 1초 전부터 이 시간까지" />
          <Range label="접속 오류 확률" value={s.errorRate} min={0} max={60} unit="%" onChange={(v) => set("errorRate", v)} hint="느려지는 구간에서 503 화면이나 처리 실패가 떠요" />
          <Range label="신청 현황 자동 갱신" value={s.autoRefresh} min={0} max={30} unit="초" onChange={(v) => set("autoRefresh", v)} hint="0이면 끔 — 직접 새로고침해야 숫자가 바뀌어요" />
        </Group>

        <Group title="화면과 진행" hint="오픈 전 화면, 확인창, 시계">
          <Choice
            label="오픈 시각 정하기"
            value={s.openMode}
            onChange={(v) => set("openMode", v)}
            options={[
              ["countdown", "시작하고 몇 초 뒤", "바로바로 여러 번 연습"],
              ["clock", "실제 시각에 맞춰", "진짜 오픈 시간처럼 시계 보고 대기"],
            ]}
          />
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">오픈 시각 (화면에 보이는 신청 기간)</span>
            <input type="time" step={1} value={s.openClock} onChange={(e) => set("openClock", e.target.value.length === 5 ? e.target.value + ":00" : e.target.value)} className="border border-[#d5dae1] rounded-md px-2 py-1 tabular-nums" />
          </label>
          {s.openMode === "countdown" && (
            <Range label="오픈까지 기다리는 시간" value={s.countdown} min={3} max={180} unit="초" onChange={(v) => set("countdown", v)} />
          )}
          <Range label="내 시계 오차" value={s.clockOffset} min={-5} max={5} step={0.1} unit="초" onChange={(v) => set("clockOffset", v)} hint="+면 내 컴퓨터 시계가 서버보다 빨라요. 시계만 믿으면 일찍 누르게 돼요" />
          <Range label="1인 최대 신청 개수" value={s.maxApply} min={1} max={5} unit="개" onChange={(v) => set("maxApply", v)} />
          <Range label="입력양식 문항 수" value={s.questions} min={1} max={3} unit="개" onChange={(v) => set("questions", v)} hint="1: 신청합니까? 예 / 2: 촬영 동의 예·아니오 / 3: 연락처 입력. 다 채워야 제출돼요" />
          <Toggle label="브라우저 기본 알림창 쓰기 (엔터로 넘기는 연습)" checked={s.nativeDialogs} onChange={(v) => set("nativeDialogs", v)} />
          <Toggle label="자동신청 방지 숫자 입력" checked={s.captcha} onChange={(v) => set("captcha", v)} />
          <Toggle label="연습 화면 위에 시계·남은 시간 보이기" checked={s.showHud} onChange={(v) => set("showHud", v)} />
        </Group>

        <Group title="신청 글" hint="설문조사 게시판에 올라오는 글들이에요. 인기 별이 많을수록 경쟁자가 몰려요">
          <div className="grid grid-cols-3 gap-2">
            <Text label="학교 이름" value={s.schoolName} onChange={(v) => set("schoolName", v)} />
            <Text label="내 이름" value={s.studentName} onChange={(v) => set("studentName", v)} />
            <Text label="학번" value={s.studentId} onChange={(v) => set("studentId", v)} />
          </div>
          <label className="block">
            <span className="text-sm font-medium">글 본문</span>
            <textarea rows={2} value={s.eventTitle} onChange={(e) => set("eventTitle", e.target.value)} className="mt-1 w-full border border-[#d5dae1] rounded-md px-2.5 py-2 bg-white" />
          </label>
          <ul className="space-y-2">
            {s.clubs.map((c, i) => (
              <li key={c.id} className="bg-white border border-[#dde1e7] rounded-lg p-2.5 grid grid-cols-[1fr_auto] gap-2">
                <input
                  aria-label={`${i + 1}번 항목 이름`}
                  value={c.name}
                  onChange={(e) => set("clubs", s.clubs.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))}
                  className="min-w-0 border-b border-transparent focus:border-[#1b64da] outline-none py-0.5 font-medium"
                />
                <button
                  aria-label={`${c.name} 삭제`}
                  onClick={() => set("clubs", s.clubs.filter((x) => x.id !== c.id))}
                  disabled={s.clubs.length <= 1}
                  className="text-[#9aa4b0] hover:text-[#d6336c] px-1 disabled:opacity-30"
                >
                  삭제
                </button>
                <div className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <label className="flex items-center gap-1.5">
                    정원
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={c.cap}
                      onChange={(e) => set("clubs", s.clubs.map((x) => (x.id === c.id ? { ...x, cap: Math.max(1, Number(e.target.value) || 1) } : x)))}
                      className="w-16 border border-[#d5dae1] rounded px-1.5 py-0.5 tabular-nums"
                    />
                    명
                  </label>
                  <span className="flex items-center gap-0.5" role="radiogroup" aria-label={`${c.name} 인기`}>
                    인기
                    {[1, 2, 3, 4, 5].map((p) => (
                      <button
                        key={p}
                        role="radio"
                        aria-checked={c.pop === p}
                        aria-label={`${p}점`}
                        onClick={() => set("clubs", s.clubs.map((x) => (x.id === c.id ? { ...x, pop: p } : x)))}
                        className="text-[18px] leading-none px-0.5"
                        style={{ color: p <= c.pop ? "#f2a93b" : "#d5dae1" }}
                      >
                        ★
                      </button>
                    ))}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button onClick={() => set("clubs", [...s.clubs, newClub()])} className="px-3 py-2 rounded-md border border-[#1b64da] text-[#1b64da] text-sm font-semibold">
              항목 추가
            </button>
            <button onClick={() => setS(defaultSettings)} className="px-3 py-2 rounded-md border border-[#d5dae1] text-sm text-[#56616e]">
              전부 기본값으로
            </button>
          </div>
        </Group>

        <section className="lg:col-span-2 bg-white rounded-xl border border-[#dde1e7] p-4 sm:p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold tracking-tight">내 연습 기록</h2>
            {records.length > 0 && (
              <button onClick={() => { clearRecords(); setRecords([]); }} className="text-sm text-[#8a94a0] hover:text-[#d6336c]">기록 지우기</button>
            )}
          </div>
          {records.length === 0 ? (
            <p className="mt-2 text-[#6b7683] text-sm">아직 기록이 없어요. 연습 화면 오른쪽 위 ‘결과’를 누르면 여기에 쌓여요. 기록은 이 기기에만 남아요.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[#6b7683] text-left">
                  <tr><th className="py-1.5 font-medium">날짜</th><th className="font-medium">인기도</th><th className="font-medium">항목</th><th className="font-medium">결과</th><th className="font-medium text-right">신청 도착</th></tr>
                </thead>
                <tbody>
                  {records.map((r) => (
                    <tr key={r.at} className="border-t border-[#eef0f3]">
                      <td className="py-2 whitespace-nowrap text-[#56616e]">{new Date(r.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                      <td style={{ color: heatColor[r.heat] }} className="whitespace-nowrap">{heatPresets[r.heat]?.label}</td>
                      <td className="max-w-[14rem] truncate">{r.club}</td>
                      <td className={r.ok ? "text-[#1b64da] font-semibold" : "text-[#d6336c]"}>{r.ok ? `성공 · ${r.rank}/${r.cap}번째` : r.note}</td>
                      <td className="text-right tabular-nums">{r.reactMs != null ? `${(r.reactMs / 1000).toFixed(3)}초` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function Group({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-[#dde1e7] p-4 sm:p-5">
      <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      <p className="text-sm text-[#6b7683]">{hint}</p>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function Range({ label, value, min, max, step = 1, unit, hint, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit: string; hint?: string; onChange: (v: number) => void;
}) {
  const id = label.replace(/\s/g, "-");
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        <span className="tabular-nums text-sm font-semibold text-[#1b64da]">{step < 1 ? value.toFixed(step < 0.1 ? 2 : 1) : value}{unit}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#1b64da] mt-1" />
      {hint && <p className="text-xs text-[#8a94a0] leading-relaxed">{hint}</p>}
    </div>
  );
}

function Text({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 w-full border border-[#d5dae1] rounded-md px-2.5 py-2 bg-white" />
    </label>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: (readonly [T, string, string])[]; onChange: (v: T) => void;
}) {
  return (
    <div>
      <p className="text-sm font-medium mb-1.5">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map(([v, t, d]) => (
          <button
            key={v}
            onClick={() => onChange(v)}
            aria-pressed={value === v}
            className={`text-left rounded-lg border p-2.5 ${value === v ? "border-[#1b64da] bg-[#eef4ff]" : "border-[#d5dae1] bg-white"}`}
          >
            <span className="block text-sm font-semibold">{t}</span>
            <span className="block text-xs text-[#6b7683] mt-0.5">{d}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span className="text-sm font-medium">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-[#1b64da]" />
    </label>
  );
}
