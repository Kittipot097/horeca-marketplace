import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { type DomainEvent, domainEvent, type EventFor, type QueueName, subscriptions } from "@horeca/contracts";
import { Logger } from "@nestjs/common";
import type { AmqpConnectionManager, ChannelWrapper } from "amqp-connection-manager";
import type { Channel, ConsumeMessage } from "amqplib";
import type pg from "pg";
import { drainOutbox } from "./outbox.js";

const EVENTS = "horeca.events";
const DEAD = "horeca.dead";
const PREFETCH = 10;
const POLL_MS = 200;

/** Thrown by a handler when trying again cannot help. The message goes straight to the dead queue. */
export class PermanentError extends Error {}

/** 0.1 s, 0.2 s, 0.4 s … up to 10 s, so a short database outage does not use up the attempts. */
const retryDelay = (attempt: number) => Math.min(100 * 2 ** (attempt - 1), 10_000);

/**
 * 1 for the first delivery. RabbitMQ 4.3+ counts a message we hand back in `x-acquired-count`, and
 * its own `x-delivery-limit` no longer applies to it, so the limit has to be enforced here.
 */
function attemptOf(message: ConsumeMessage): number {
  const headers = message.properties.headers ?? {};
  return 1 + Number(headers["x-acquired-count"] ?? headers["x-delivery-count"] ?? 0);
}

async function declareQueues(channel: Channel, maxAttempts: number) {
  await channel.assertExchange(EVENTS, "topic");
  await channel.assertExchange(DEAD, "direct");
  for (const [queue, types] of Object.entries(subscriptions)) {
    await channel.assertQueue(`${queue}.dead`, { arguments: { "x-queue-type": "quorum" } });
    await channel.bindQueue(`${queue}.dead`, DEAD, queue);
    await channel.assertQueue(queue, {
      arguments: {
        "x-queue-type": "quorum",
        // Catches messages that crash the process, which never get as far as the limit below.
        "x-delivery-limit": maxAttempts,
        "x-dead-letter-exchange": DEAD,
        "x-dead-letter-routing-key": queue,
      },
    });
    for (const type of types) await channel.bindQueue(queue, EVENTS, type);
  }
}

/** Sends what is in the outbox and feeds incoming events to handlers. Delivery is at least once. */
export class MessageBus {
  private readonly logger = new Logger(MessageBus.name);
  private readonly publisher: ChannelWrapper;
  private readonly consumers = new Set<{ channel: Channel; tag: string }>();
  private readonly inFlight = new Set<Promise<void>>();
  private readonly stopping = new AbortController();
  private relay: Promise<void> = Promise.resolve();
  private canPublish = false;
  private subscribed = 0;

  constructor(
    private readonly broker: AmqpConnectionManager,
    private readonly database: pg.Pool,
    private readonly maxAttempts = 20,
  ) {
    this.publisher = broker.createChannel({
      setup: async (channel: Channel) => {
        await declareQueues(channel, maxAttempts);
        this.canPublish = true;
        channel.once("close", () => {
          this.canPublish = false;
        });
      },
    });
    this.publisher.on("error", (error: unknown) => this.logger.warn(`Publisher channel: ${String(error)}`));
  }

  /** Being connected is not enough: the queues must exist and every subscription must be receiving. */
  isReady() {
    return this.broker.isConnected() && this.canPublish && this.consumers.size === this.subscribed;
  }

  start() {
    this.relay = this.relayLoop();
  }

  private async relayLoop() {
    while (!this.stopping.signal.aborted) {
      let full = false;
      try {
        // Without a connection the events simply stay in the outbox.
        if (this.broker.isConnected()) ({ full } = await drainOutbox(this.database, (event) => this.publish(event)));
      } catch (error) {
        this.logger.warn(`Outbox: ${String(error)}`);
      }
      if (!full) await sleep(POLL_MS, undefined, { signal: this.stopping.signal }).catch(() => undefined);
    }
  }

  /** Resolves once the broker has stored the message. */
  private async publish(event: DomainEvent) {
    const body = Buffer.from(JSON.stringify(event));
    await this.publisher.publish(EVENTS, event.type, body, { persistent: true, contentType: "application/json", timeout: 5000 });
  }

  /** The setup function runs again after every reconnect, so consuming resumes by itself. */
  subscribe<Queue extends QueueName>(queue: Queue, handle: (event: EventFor<Queue>) => Promise<void>) {
    this.subscribed += 1;
    const wrapper = this.broker.createChannel({
      setup: async (channel: Channel) => {
        await declareQueues(channel, this.maxAttempts);
        await channel.prefetch(PREFETCH);
        const consumer = { channel, tag: `${queue}.${randomUUID()}` };
        await channel.consume(queue, (message) => {
          // The broker ended this subscription, for example because the queue was deleted.
          if (!message) return void this.consumers.delete(consumer);
          const work = this.process(queue, channel, message, handle);
          this.inFlight.add(work);
          void work.finally(() => this.inFlight.delete(work));
        }, { consumerTag: consumer.tag });
        this.consumers.add(consumer);
        channel.once("close", () => this.consumers.delete(consumer));
      },
    });
    wrapper.on("error", (error: unknown) => this.logger.warn(`${queue} channel: ${String(error)}`));
  }

  private async process<Queue extends QueueName>(
    queue: Queue,
    channel: Channel,
    message: ConsumeMessage,
    handle: (event: EventFor<Queue>) => Promise<void>,
  ) {
    let settle = () => channel.ack(message);
    try {
      await handle(this.parse(queue, message));
    } catch (error) {
      const attempt = attemptOf(message);
      const giveUp = error instanceof PermanentError || attempt >= this.maxAttempts;
      this.logger.warn(`${queue}: attempt ${attempt} failed, ${giveUp ? "moved to the dead queue" : "will retry"}: ${String(error)}`);
      if (!giveUp) {
        await sleep(retryDelay(attempt), undefined, { signal: this.stopping.signal }).catch(() => undefined);
      }
      settle = () => channel.nack(message, false, !giveUp);
    }
    try {
      settle();
    } catch {
      // The channel closed meanwhile. The broker delivers the message again, which handlers allow.
    }
  }

  private parse<Queue extends QueueName>(queue: Queue, message: ConsumeMessage): EventFor<Queue> {
    let event: DomainEvent;
    try {
      event = domainEvent.parse(JSON.parse(message.content.toString()));
    } catch (error) {
      throw new PermanentError(`Unreadable message: ${String(error)}`);
    }
    const accepted: readonly string[] = subscriptions[queue];
    if (!accepted.includes(event.type)) throw new PermanentError(`Unexpected ${event.type}`);
    return event as EventFor<Queue>;
  }

  /** Stop taking messages, finish the ones in progress, then disconnect. */
  async stop() {
    this.stopping.abort();
    await Promise.allSettled([...this.consumers].map(({ channel, tag }) => channel.cancel(tag)));
    await Promise.allSettled([this.relay, ...this.inFlight]);
    await this.broker.close();
  }
}
