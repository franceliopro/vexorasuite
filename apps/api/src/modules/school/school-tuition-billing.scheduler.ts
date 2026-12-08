import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { JobLeaseService } from "../../common/job-lease.service";
import { schedulersEnabled } from "../../common/scheduler-mode";
import { SchoolTuitionBillingService } from "./school-tuition-billing.service";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Ciclo diário da mensalidade InfinitePay: gera cobrança, envia link e lembra não pagos. */
@Injectable()
export class SchoolTuitionBillingScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchoolTuitionBillingScheduler.name);
  private startupTimer?: NodeJS.Timeout;
  private dailyTimer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly billing: SchoolTuitionBillingService,
    private readonly lease: JobLeaseService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === "test" || !schedulersEnabled()) return;
    this.startupTimer = setTimeout(() => {
      void this.run();
      this.dailyTimer = setInterval(() => void this.run(), DAY_MS);
      this.dailyTimer.unref();
    }, 90_000);
    this.startupTimer.unref();
  }

  onModuleDestroy() {
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.dailyTimer) clearInterval(this.dailyTimer);
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      if (!(await this.lease.claim("school-tuition-billing", 30 * 60 * 1000))) return;
      const summary = await this.billing.runDailyCycle();
      this.logger.log(`Mensalidade InfinitePay: ${JSON.stringify(summary)}`);
    } catch (error) {
      this.logger.error(
        "Falha no ciclo diário de mensalidade InfinitePay.",
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.running = false;
    }
  }
}
