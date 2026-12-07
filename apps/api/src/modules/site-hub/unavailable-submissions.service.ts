import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { SubmissionDecision, SubmissionRecord, SubmissionsClient } from "./submissions-client";

const MESSAGE =
  "O destino de submissões não está configurado. O processo do formulário será revisto; nenhuma submissão foi registrada.";

/**
 * Substituto explícito após a remoção de Payload e Directus: sem destino,
 * listar/decidir falha com 503 em vez de fingir sucesso ou perder o lead
 * em silêncio.
 */
@Injectable()
export class UnavailableSubmissionsService implements SubmissionsClient {
  assertConfigured(_tenantId: string): void {
    throw new ServiceUnavailableException(MESSAGE);
  }

  async listPending(_tenantId: string): Promise<SubmissionRecord[]> {
    throw new ServiceUnavailableException(MESSAGE);
  }

  async findByKey(_tenantId: string, _submissionKey: string): Promise<SubmissionRecord | null> {
    throw new ServiceUnavailableException(MESSAGE);
  }

  async decide(
    _tenantId: string,
    _id: string,
    _decision: SubmissionDecision,
    _reason: string | null,
  ): Promise<void> {
    throw new ServiceUnavailableException(MESSAGE);
  }
}
