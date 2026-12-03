import { BadRequestException, Body, Controller, Headers, Post, UnauthorizedException } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import { MissedCallFollowupService } from "./telephony-missed-call-followup.service";

function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

@Controller("internal/telephony")
export class TelephonyMissedCallInternalController {
  constructor(private readonly followup: MissedCallFollowupService) {}

  @Post("missed-call-followup")
  async missedCallFollowup(
    @Headers("x-telephony-followup-secret") secret: string | undefined,
    @Body() body: any,
  ) {
    const expected = process.env.TELEPHONY_FOLLOWUP_SECRET?.trim() || "";
    if (!expected) throw new UnauthorizedException("Integração interna de telefonia não configurada.");
    if (!secret || !safeEqual(secret, expected)) throw new UnauthorizedException("Segredo interno inválido.");

    const tenantId = typeof body?.tenantId === "string" ? body.tenantId : "";
    const provider = typeof body?.provider === "string" ? body.provider.trim().toUpperCase() : "";
    const externalCallId = typeof body?.externalCallId === "string" ? body.externalCallId.trim() : "";
    const callerPhone = typeof body?.callerPhone === "string" ? body.callerPhone.trim() : "";
    const occurredAt = typeof body?.occurredAt === "string" ? body.occurredAt : "";
    const reason = typeof body?.reason === "string" ? body.reason : null;

    if (!tenantId || !provider || !externalCallId || !callerPhone || !occurredAt) {
      throw new BadRequestException("Payload de chamada perdida inválido.");
    }

    return this.followup.handleMissedCall({ tenantId, provider, externalCallId, callerPhone, occurredAt, reason });
  }
}
