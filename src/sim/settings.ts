export type Club = { id: string; name: string; teacher: string; cap: number; pop: number };

export type Settings = {
  schoolName: string;
  studentName: string;
  studentId: string;
  eventTitle: string; // 게시글 본문 첫 줄
  questions: number; // 입력양식 문항 수 1~3
  clubs: Club[];
  maxApply: number;
  // 경쟁
  heat: number; // 1~5 축제 인기도 프리셋
  students: number;
  joinRate: number; // %
  medianReact: number; // 초
  spread: number; // 반응 속도 편차 (lognormal sigma)
  lateRate: number; // % 늦게 들어오는 학생
  retry: boolean; // 떨어진 학생이 다른 동아리로 다시 신청
  cancelRate: number; // 동아리당 취소표 개수
  // 서버
  refreshMin: number; // ms
  refreshMax: number; // ms
  rushFactor: number; // 오픈 직후 지연 배율
  rushSeconds: number;
  errorRate: number; // %
  applyDelay: number; // ms
  // 화면
  openMode: "countdown" | "clock";
  countdown: number; // 초
  openClock: string; // "18:00:00" 실제 시각 모드
  clockOffset: number; // 초, 내 시계 - 서버 시계
  autoRefresh: number; // 초, 0 = 끔
  nativeDialogs: boolean; // 브라우저 진짜 알림창
  captcha: boolean;
  showHud: boolean;
};

export const heatPresets: Record<number, { label: string; desc: string; joinRate: number; medianReact: number; spread: number; lateRate: number; rushFactor: number; errorRate: number }> = {
  1: { label: "한산", desc: "관심 있는 몇 명만 들어와요", joinRate: 35, medianReact: 9, spread: 0.9, lateRate: 40, rushFactor: 1, errorRate: 0 },
  2: { label: "보통", desc: "인기 부스만 금방 차요", joinRate: 60, medianReact: 5, spread: 0.8, lateRate: 25, rushFactor: 1.2, errorRate: 2 },
  3: { label: "인기", desc: "1분 안에 대부분 마감돼요", joinRate: 80, medianReact: 3, spread: 0.7, lateRate: 12, rushFactor: 1.5, errorRate: 5 },
  4: { label: "매우 인기", desc: "10초 안에 인기 부스가 끝나요", joinRate: 92, medianReact: 1.8, spread: 0.6, lateRate: 6, rushFactor: 2, errorRate: 10 },
  5: { label: "전쟁", desc: "전교생이 오픈 1초 전부터 대기해요", joinRate: 100, medianReact: 1.0, spread: 0.5, lateRate: 2, rushFactor: 3, errorRate: 18 },
};

const id = () => Math.random().toString(36).slice(2, 9);

export const defaultSettings: Settings = {
  schoolName: "한민고등학교",
  studentName: "연습생",
  studentId: "10101",
  eventTitle: "축제 동아리 공연·체험 선착순 신청입니다. 신청 후 취소는 담당 선생님께 문의하세요.",
  questions: 1,
  clubs: [
    { id: id(), name: "[밴드부] 축제 메인 공연 스탠딩석 관람 신청", teacher: "김OO", cap: 120, pop: 5 },
    { id: id(), name: "[댄스부] 축제 무대 앞줄 관람 신청", teacher: "이OO", cap: 60, pop: 5 },
    { id: id(), name: "[방탈출동아리] 공포 방탈출 체험 신청", teacher: "박OO", cap: 24, pop: 4 },
    { id: id(), name: "[제과제빵반] 쿠키 만들기 체험 신청", teacher: "최OO", cap: 16, pop: 4 },
    { id: id(), name: "[사진부] 즉석 네컷 사진관 예약", teacher: "정OO", cap: 40, pop: 3 },
    { id: id(), name: "[과학탐구반] 액체질소 아이스크림 체험 신청", teacher: "한OO", cap: 25, pop: 3 },
    { id: id(), name: "[보드게임부] 축제 토너먼트 참가 신청", teacher: "윤OO", cap: 32, pop: 2 },
    { id: id(), name: "[독서토론반] 북카페 좌석 예약", teacher: "강OO", cap: 30, pop: 1 },
  ],
  maxApply: 1,
  heat: 3,
  students: 700,
  ...pickHeat(3),
  retry: true,
  cancelRate: 1,
  refreshMin: 20,
  refreshMax: 150,
  rushSeconds: 8,
  applyDelay: 150,
  openMode: "countdown",
  countdown: 20,
  openClock: "18:00:00",
  clockOffset: 0,
  autoRefresh: 0,
  nativeDialogs: true,
  captcha: false,
  showHud: true,
};

export function pickHeat(h: number) {
  const p = heatPresets[h];
  return { joinRate: p.joinRate, medianReact: p.medianReact, spread: p.spread, lateRate: p.lateRate, rushFactor: p.rushFactor, errorRate: p.errorRate };
}

export const newClub = (): Club => ({ id: id(), name: "새 동아리", teacher: "OOO", cap: 20, pop: 3 });

const KEY = "riro-sim-settings-v3";
const REC = "riro-sim-records-v1";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings, ...JSON.parse(raw) };
  } catch {}
  return defaultSettings;
}
export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export type PracticeRecord = {
  at: number;
  heat: number;
  club: string;
  ok: boolean;
  reactMs: number | null; // 오픈 후 신청 도착까지
  rank: number | null;
  cap: number;
  fullAtMs: number | null; // 그 동아리 마감 시점
  note: string;
};
export function loadRecords(): PracticeRecord[] {
  try {
    return JSON.parse(localStorage.getItem(REC) || "[]");
  } catch {
    return [];
  }
}
export function addRecord(r: PracticeRecord) {
  const all = [r, ...loadRecords()].slice(0, 50);
  localStorage.setItem(REC, JSON.stringify(all));
}
export function clearRecords() {
  localStorage.removeItem(REC);
}
