/**
 * 방 하나와 실시간으로 이어져 있기(W2-② · D11-W2-2) — 출입증 받기 · 붙기 · 새로 받기 · 끊기면 다시 잇기.
 * 리액트와 떼어 두었어요(시험: tests/unit/world-link.test.ts). 화면과는 useLive.ts가 이어요.
 *
 * - 붙을 때마다 놓친 글을 한 번 받아요(붙기 전에 올라온 글 — joined).
 * - 붙은 **뒤에** 출입증을 한 번 더 물어 채널이 그대로인지 봐요(check). 방의 모습이 바뀌면 채널 이름도 바뀌는데, 출입증을 받고 붙는 사이에 바뀌면 그 소식을 못 들은 채
 *   버려진 채널에 붙어 있게 돼요 — "이어져 있음"인데 출입증을 새로 받을 때까지 아무것도 안 와요(고침 2026-12-26 · D11-W8-2 14장).
 * - 출입증이 끝나기 전에 새로 받아요. 그때 들을 채널이 달라졌으면(누가 빠짐) 끊고 새로 붙어요.
 * - 끊기면 전부 버리고 처음부터(라이브러리의 저절로 잇기는 안 써요 — 출입증이 끝난 채 두드리지 않게). 다시 잇는 횟수에는 끝이 있어요.
 * - 이 홈이 실시간을 안 쓰면(값 없음) 한 번 묻고 끝이에요.
 */
import type { Result } from "@/lib/data/types";
import { readFaces, readFix, readLine, readTyping } from "@/lib/world/live";
import { LIVE, RT_TOKEN } from "@/lib/world/limits";
import type { FaceNews, LiveLine, LivePass, MsgLine } from "@/lib/world/types";

/** off = 안 씀(이 홈 · 이 방) · wait = 잇는 중 · on = 이어져 있음 · lost = 끊긴 채(화면에 [새 글 보기]가 나와요) */
export type LinkState = "off" | "wait" | "on" | "lost";
type On = Extract<LivePass, { on: true }>;
/** 서비스에 붙은 것 하나 */
export type Wire = {
  /** 새 출입증으로 바꿔 끼우기 — 다른 방의 신호 채널도 새 출입증에 적힌 대로 맞춰요 */
  auth: (p: On) => void;
  say: (event: string, payload: object) => void;
  close: () => void;
};
/** joined = 글 채널 모두(방 전체 · GM · 내 캐릭터)에 붙었을 때 한 번 · got의 stream = 온 채널(a · g · c:번호 · t) · bump = 다른 방의 신호 */
export type WireOn = { joined: () => void; down: () => void; got: (event: string, payload: unknown, stream: string) => void; bump: (room: string) => void };
export type Deps = {
  pass: () => Promise<Result<LivePass> | null>;
  open: (p: On, on: WireOn) => Promise<Wire>;
  state: (s: LinkState) => void;
  /** 붙었어요 — 붙기 전에 올라온 글을 받을 때. last = 서버가 말한 마지막 글의 때 */
  joined: () => void;
  /** 이어져 있는 동안 출입증을 새로 받으며 안, 채널마다의 마지막 줄 · 마지막으로 바뀐 때(받은 것보다 뒤면 빠진 글이 있는 거예요) */
  last: (marks: Record<string, string | null>, touch: string | null) => void;
  line: (stream: string, l: LiveLine) => void;
  fix: (l: MsgLine) => void;
  bump: (room: string) => void;
  typing: (c: string, on: boolean) => void;
  /** 캐릭터의 겉(막대 · 장착)이 바뀌었어요 */
  faces: (news: FaceNews[]) => void;
  /** 방의 모습 · 내 자리가 바뀌었어요 */
  room: () => void;
  /** 이 방을 더 못 봐요 */
  gone: () => void;
};

export function startLink(d: Deps) {
  let wire: Wire | null = null;
  let pass: On | null = null;
  let turn = 0; // 새로 시작할 때마다 하나씩 — 늦게 온 옛 답을 버려요
  let tries = 0;
  let shifted = false; // 채널이 바뀌어 새로 붙는 중 — 그사이의 "방 소식"은 못 들어서, 붙은 뒤에 방의 모습을 한 번 더 받아요
  let state: LinkState | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let lost: ReturnType<typeof setTimeout> | undefined;

  const set = (s: LinkState) => {
    clearTimeout(lost);
    if (s === "wait" && state === "lost") return; // 다시 잇는 동안에는 [새 글 보기]를 그대로 둬요
    if (s === "wait") lost = setTimeout(() => set("lost"), LIVE.lostSec * 1000);
    if (s === state) return;
    state = s;
    d.state(s);
  };
  const after = (sec: number, fn: () => void) => timers.push(setTimeout(fn, sec * 1000));
  const drop = () => {
    turn += 1;
    timers.forEach((t) => clearTimeout(t));
    timers = [];
    wire?.close();
    wire = null;
    pass = null;
  };
  const again = () => {
    drop();
    const wait = LIVE.retrySec[tries];
    if (wait === undefined) return set("lost");
    tries += 1;
    set("wait");
    // 여럿이 한꺼번에 끊겨도 한꺼번에 두드리지 않게 조금씩 어긋나게
    after(wait * (0.8 + Math.random() * 0.4), () => void connect());
  };
  /** 출입증의 답을 봐요. 이어 갈 수 없으면 null */
  const take = (r: Result<LivePass> | null): On | null => {
    if (r?.ok && r.data.on) return r.data;
    if (r === null) {
      again();
      return null;
    }
    drop();
    set("off");
    if (!r.ok) d.gone();
    return null;
  };
  const renewLater = (p: On) => after(Math.max(5, p.ttl - RT_TOKEN.renewBeforeSec), () => void renew());

  const moved = () => {
    shifted = true;
    return connect();
  };

  async function connect(): Promise<void> {
    drop();
    const mine = turn;
    set("wait");
    const r = await d.pass().catch(() => null);
    if (mine !== turn) return;
    const p = take(r);
    if (!p) return;
    pass = p;
    after(LIVE.joinSec, again);
    const opened = await d
      .open(p, {
        joined: () => {
          if (mine !== turn) return;
          timers.forEach((t) => clearTimeout(t));
          timers = [];
          set("on");
          renewLater(p);
          after(30, () => (tries = 0)); // 붙자마자 끊기기를 되풀이하면 횟수를 안 돌려놔요
          d.joined();
          if (shifted) d.room();
          shifted = false;
          void check(true);
        },
        down: () => mine === turn && again(),
        bump: (room) => mine === turn && d.bump(room),
        got: (event, payload, stream) => {
          if (mine !== turn) return;
          if (event === "line") {
            const l = readLine(payload);
            if (l) d.line(stream, l);
          } else if (event === "fix") {
            const l = readFix(payload);
            if (l) d.fix(l);
          } else if (event === "typing") {
            const t = readTyping(payload);
            if (t) d.typing(t.c, t.on);
          } else if (event === "char") {
            const n = readFaces(payload);
            if (n.length) d.faces(n);
          } else if (event === "room") {
            d.room();
            void renew();
          }
        },
      })
      .catch(() => null);
    if (mine !== turn) return opened?.close();
    if (!opened) return again();
    wire = opened;
  }

  /** 붙는 사이에 채널이 바뀌지 않았나 — 바뀌었으면 새로 붙어요. 붙은 뒤에 바뀌는 것은 "방 소식"으로 들어요(그래서 한 번이면 돼요) */
  async function check(retry: boolean): Promise<void> {
    const mine = turn;
    const r = await d.pass().catch(() => null);
    if (mine !== turn || !pass) return;
    if (r === null) return void (retry && after(LIVE.checkSec, () => void check(false)));
    const p = take(r);
    if (!p) return;
    if (p.hear.join() !== pass.hear.join()) return void moved();
    // 다른 방의 신호 채널도 그사이 바뀌었을 수 있어요
    const names = (x: On) => x.rooms.map((y) => y.topic).sort().join();
    if (wire && names(p) !== names(pass)) {
      pass = p;
      wire.auth(p);
    }
  }

  /** 출입증만 새로 — 들을 채널이 그대로면 이어진 채로 바꿔 끼워요 */
  async function renew(): Promise<void> {
    const mine = turn;
    const r = await d.pass().catch(() => null);
    if (mine !== turn) return;
    const p = take(r);
    if (!p || !pass) return;
    if (p.hear.join() !== pass.hear.join()) return void moved();
    if (!wire) return void connect();
    pass = p;
    wire.auth(p);
    timers.forEach((t) => clearTimeout(t));
    timers = [];
    tries = 0;
    renewLater(p);
    d.last(p.marks, p.touch);
  }

  void connect();
  return {
    /** 쓰는 중 보내기 — 보낼 수 있는 사람이고 이어져 있을 때만 */
    say: (c: string, on: boolean) => {
      if (state === "on" && pass?.say) wire?.say("typing", { c, on });
    },
    /** 탭으로 돌아옴 · 인터넷이 돌아옴 — 이어져 있지 않으면 바로 다시 */
    wake: (force: boolean) => {
      if (state === "off" || (state === "on" && !force)) return;
      tries = 0;
      void connect();
    },
    /** 탭이 뒤로 감 — 끊어 둬요 */
    sleep: () => {
      if (state === "off") return;
      drop();
      set("wait");
    },
    stop: () => {
      drop();
      clearTimeout(lost);
    },
  };
}
