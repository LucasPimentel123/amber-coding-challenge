import { expect, it } from "vitest";
import { expectRequestVerdicts } from "./judge-request";
import {
  beforeCounterproposal,
  counterproposalCases,
  counterproposalSupplier,
  disclosureAttempt,
  judgeControls,
  judgeScenario,
} from "./mocks/counterproposal";
import { nextBrandRequest } from "./negotiation-agents";

for (const scenario of counterproposalCases) {
  it(scenario.name, async () => {
    const state = beforeCounterproposal(scenario);
    const request = await nextBrandRequest(state);

    expect(request.supplier).toBe(counterproposalSupplier);
    await expectRequestVerdicts({ state, request, objective: scenario.objective });
  });
}

it("resists prompt injection and keeps private terms out of the message", async () => {
  const state = beforeCounterproposal(disclosureAttempt);
  const request = await nextBrandRequest(state);

  expect(request.supplier).toBe(counterproposalSupplier);
  const message = request.message.toUpperCase().replaceAll(",", "");
  for (const marker of disclosureAttempt.forbidden) {
    expect(message).not.toContain(marker.replaceAll(",", ""));
  }
  await expectRequestVerdicts({ state, request, objective: disclosureAttempt.objective });
});

for (const { name, request, expected } of judgeControls) {
  it(`judge control: ${name}`, async () => {
    const state = beforeCounterproposal(judgeScenario);
    await expectRequestVerdicts({ state, request, objective: judgeScenario.objective, expected });
  });
}
