import type { Ball } from '@krikbuzz/shared';
import { coloursOf } from '../teams';
import { CONTACT, plan, RUN_UP_MS, type Plan } from './delivery';
import { UMPIRE_MS } from './effects';
import { drawBack } from './ground';
import type { Moment, Picture } from './picture';
import { drawFront } from './scene';

const REPLAY_SPEED = 0.5;
/** A replay starts just before the ball leaves the hand. */
const REPLAY_FROM = -320;
/** More would cost battery for no visible gain. */
const MAX_PIXELS = 2_600_000;

/** A drawing that takes this long leaves a phone little time to answer a tap. */
const SLOW_MS = 11;

const NOBODY_YET = { batter: '', nonStriker: '', bowler: '' };

interface Showing {
  shot: Plan | null;
  /** performance.now() when the ball left the hand. */
  since: number;
}

/**
 * Plays deliveries on two canvases, with the page's own score text sandwiched between them.
 * React says what to play; this class only keeps the clock and draws.
 */
export class StagePlayer {
  fans = 0;
  private live: Showing = { shot: null, since: performance.now() - 2500 + RUN_UP_MS };
  private replaying: (Showing & { onEnd: () => void }) | null = null;
  /** Expected time between balls, so the bowler starts his run-up at the right moment. */
  private gap = 2500;
  private frame = 0;
  private still = false;
  private calling: Plan | null = null;
  /** How long a drawing takes, averaged, and whether the last frame was left out. */
  private cost = 0;
  private skipped = false;
  private readonly pens: [CanvasRenderingContext2D, CanvasRenderingContext2D];
  private picture: Picture = {
    width: 0,
    height: 0,
    aim: { x: 0.5, y: 0.66 },
    batting: coloursOf(''),
    bowling: coloursOf(''),
    kits: { batting: coloursOf(''), bowling: coloursOf('') },
    names: '',
  };

  constructor(
    private readonly back: HTMLCanvasElement,
    private readonly front: HTMLCanvasElement,
    /** Told when the umpire makes a call, and again with null when it is over. */
    private readonly onCall: (shot: Plan | null) => void,
  ) {
    this.pens = [back.getContext('2d')!, front.getContext('2d')!];
  }

  setTeams(batting: string, bowling: string): void {
    const kits = { batting: coloursOf(batting), bowling: coloursOf(bowling) };
    this.picture = {
      ...this.picture,
      ...kits,
      kits,
      names: `${batting} v ${bowling}`,
    };
    this.redraw();
  }

  resize(width: number, height: number): void {
    if (width === this.picture.width && height === this.picture.height) return;
    const density = Math.min(devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (width * height)));
    for (const canvas of [this.back, this.front]) {
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
    }
    this.pens.forEach((pen) => pen.setTransform(density, 0, 0, density, 0, 0));
    // a wide stage has room for the score on the left, so the pitch moves to the right
    const aim = { x: width > height * 1.1 ? 0.62 : 0.5, y: 0.66 };
    this.picture = { ...this.picture, width, height, aim };
    this.redraw();
  }

  /** A ball has just arrived: the bowler lets go of it now. */
  bowl(ball: Ball): void {
    const now = performance.now();
    if (this.live.shot) this.gap = Math.min(3000, Math.max(1000, now - this.live.since));
    this.live = { shot: plan(ball), since: now };
    this.redraw();
  }

  /** Shows an old ball again, slowly. Live balls carry on arriving underneath. */
  replay(ball: Ball, onEnd: () => void): void {
    this.replaying = {
      shot: plan(ball),
      since: performance.now() - REPLAY_FROM / REPLAY_SPEED,
      onEnd,
    };
    this.redraw();
  }

  stopReplay(): void {
    this.replaying = null;
    this.redraw();
  }

  /** Still draws one picture per ball instead of moving. */
  setStill(still: boolean): void {
    this.still = still;
    this.redraw();
  }

  start(): void {
    if (this.frame === 0) this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    // a slow phone draws every second frame
    this.skipped = this.cost > SLOW_MS && !this.skipped;
    if (this.still || this.skipped) return;
    const before = performance.now();
    this.draw(now);
    this.cost += (performance.now() - before - this.cost) * 0.1;
  };

  private redraw(): void {
    if (this.still || this.frame === 0) this.draw(performance.now());
  }

  private draw(now: number): void {
    if (this.picture.width === 0) return;
    const { shot, t, interval } = this.moment(now);
    const calling = shot?.call && t >= shot.callAt && t < shot.callAt + UMPIRE_MS ? shot : null;
    if (calling !== this.calling && !this.still) {
      this.calling = calling;
      this.onCall(calling);
    }
    // a wicket floods the ground with the fielding side's colours
    const { batting, bowling } = this.picture;
    const picture =
      calling?.call === 'out'
        ? { ...this.picture, batting: bowling, bowling: batting }
        : this.picture;
    const moment: Moment = {
      plan: t < 0 || t >= interval ? null : shot,
      t,
      interval,
      fans: this.fans,
      cast: shot?.ball ?? NOBODY_YET,
      clock: this.still ? 0 : now,
    };
    drawBack(this.pens[0], picture, moment);
    drawFront(this.pens[1], picture, moment);
  }

  private moment(now: number): { shot: Plan | null; t: number; interval: number } {
    const showing = this.replaying ?? this.live;
    const { shot } = showing;
    if (this.still) {
      const best = shot?.call ? shot.callAt + 420 : CONTACT;
      return { shot, t: best, interval: 60_000 };
    }
    if (!this.replaying) return { shot, t: now - showing.since, interval: this.gap };

    const t = (now - showing.since) * REPLAY_SPEED;
    if (t > shot!.callAt + UMPIRE_MS) {
      const { onEnd } = this.replaying;
      this.replaying = null;
      onEnd();
    }
    // before release, t counts up to the end of an imaginary gap so the run-up is drawn
    return t < 0
      ? { shot: null, t: this.gap + t, interval: this.gap }
      : { shot, t, interval: 60_000 };
  }
}
