import type pg from 'pg';

/** One browser that wants alerts, as the browser describes itself. */
export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

type Row = { endpoint: string; p256dh: string; auth: string };
const toSubscription = ({ endpoint, ...keys }: Row): Subscription => ({ endpoint, keys });

/** Who has asked for wicket alerts, for which match, and until when. */
export class Subscriptions {
  constructor(private readonly pool: pg.Pool) {}

  /** A browser has one row. Asking again moves it to the match it asked about last. */
  async save(matchId: string, untilInstance: number, to: Subscription): Promise<void> {
    await this.pool.query(
      `insert into push_subscriptions (match_id, until_instance, endpoint, p256dh, auth)
       values ($1, $2, $3, $4, $5)
       on conflict (endpoint) do update set match_id = $1, until_instance = $2, p256dh = $4, auth = $5`,
      [matchId, untilInstance, to.endpoint, to.keys.p256dh, to.keys.auth],
    );
  }

  async remove(endpoint: string): Promise<void> {
    await this.pool.query('delete from push_subscriptions where endpoint = $1', [endpoint]);
  }

  /** Picking a browser also marks it, so two wickets close together cannot both reach it. */
  async due(matchId: string, instance: number): Promise<Subscription[]> {
    const { rows } = await this.pool.query<Row>(
      `update push_subscriptions set last_sent_at = now()
       where match_id = $1 and until_instance >= $2
         and (last_sent_at is null or last_sent_at < now() - interval '1 minute')
       returning endpoint, p256dh, auth`,
      [matchId, instance],
    );
    return rows.map(toSubscription);
  }

  /** The match they asked about is over, so they come off the list and hear the result. */
  async takeFinished(matchId: string, instance: number): Promise<Subscription[]> {
    const { rows } = await this.pool.query<Row>(
      `delete from push_subscriptions where match_id = $1 and until_instance <= $2
       returning endpoint, p256dh, auth`,
      [matchId, instance],
    );
    return rows.map(toSubscription);
  }

  async forgetMatch(matchId: string): Promise<void> {
    await this.pool.query('delete from push_subscriptions where match_id = $1', [matchId]);
  }
}
