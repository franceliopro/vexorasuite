import { ServiceUnavailableException } from "@nestjs/common";
import { UnavailableSubmissionsService } from "./unavailable-submissions.service";

describe("UnavailableSubmissionsService", () => {
  const service = new UnavailableSubmissionsService();

  it("falha explicitamente sem destino configurado", async () => {
    expect(() => service.assertConfigured("tenant")).toThrow(ServiceUnavailableException);
    await expect(service.listPending("tenant")).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.findByKey("tenant", "key")).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.decide("tenant", "id", "APPROVED", null)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
