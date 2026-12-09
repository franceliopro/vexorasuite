import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { JobLeaseService } from "../../common/job-lease.service";
import { schedulersEnabled } from "../../common/scheduler-mode";
import { AppointmentsService } from "./appointments.service";

const TICK_MS = 60_000;

/**
 * Varredura de lembretes de compromissos no scheduler existente (mesmo padrão do
 * SchoolTuitionBillingScheduler): timer no processo de scheduler, trava por lease
 * no banco e geração idempotente no service — réplicas não duplicam tarefas.
 */
@Injectable()
export class AppointmentsScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppointmentsScheduler.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly appointments: AppointmentsService,
    private readonly lease: JobLeaseService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === "test" || !schedulersEnabled()) return;
    this.timer = setInterval(() => void this.run(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run() {
    if (this.running) return;
    this.running = true;
    try {
      if (!(await this.lease.claim("appointments-reminders", TICK_MS - 5_000))) return;
      const summary = await this.appointments.processDueReminders();
      if (summary.created || summary.expired) {
        this.logger.log(`Lembretes de compromissos: ${JSON.stringify(summary)}`);
      }
    } catch (error) {
      this.logger.error(
        "Falha na varredura de lembretes de compromissos.",
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.running = false;
    }
  }
}
