import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { JobLeaseService } from "../../common/job-lease.service";
import { schedulersEnabled } from "../../common/scheduler-mode";
import { MusicSchoolRemindersService } from "./music-school-reminders.service";

const INTERVAL_MS = 5 * 60 * 1000;

/** Ciclo de 5 min dos lembretes da escola de música (mensalidade/aula). */
@Injectable()
export class MusicSchoolRemindersScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MusicSchoolRemindersScheduler.name);
  private startupTimer?: NodeJS.Timeout;
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly reminders: MusicSchoolRemindersService,
    private readonly lease: JobLeaseService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === "test" || !schedulersEnabled()) return;
    this.startupTimer = setTimeout(() => {
      void this.run();
      this.timer = setInterval(() => void this.run(), INTERVAL_MS);
      this.timer.unref();
    }, 120_000);
    this.startupTimer.unref();
  }

  onModuleDestroy() {
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.timer) clearInterval(this.timer);
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      if (!(await this.lease.claim("music-school-reminders", INTERVAL_MS))) return;
      const summary = await this.reminders.runCycle();
      if (summary.sent || summary.failed) this.logger.log(`Lembretes escola de música: ${JSON.stringify(summary)}`);
    } catch (error) {
      this.logger.error(
        "Falha no ciclo de lembretes da escola de música.",
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.running = false;
    }
  }
}
