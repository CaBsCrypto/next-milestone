import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import anchor from "@anchor-lang/core";
import { createMint, transfer } from "@solana/spl-token";
import {
  advance,
  approve,
  approveAndRelease,
  balance,
  call,
  campaignState,
  cancelDispute,
  claim,
  clock,
  commitment,
  contribute,
  deriveCampaign,
  evidence,
  finalize,
  makeFixture,
  manifestEntry,
  milestoneAccounts,
  milestoneState,
  openDispute,
  ownerAta,
  proposalState,
  publishProposal,
  release,
  variant,
  waitForClock,
} from "./chain.mjs";

const localWindows = { evidence: 10, review: 10, grace: 4, objection: 6, resolution: 10 };
const devnetWindows = { evidence: 30, review: 40, grace: 10, objection: 12, resolution: 40 };

function statusIs(account, expected) {
  assert.deepEqual(Object.keys(account.status), [expected], `Expected state ${expected}`);
}

async function assertRejected(action, label, code) {
  await assert.rejects(action, (error) => {
    const logs = (error?.logs ?? error?.transactionLogs ?? []).join("\n");
    assert.match(logs, new RegExp(`Error Code: ${code}\\b`), label);
    return true;
  }, label);
}

async function start(world, local, extra = {}) {
  return makeFixture(world, {
    nonce: randomBytes(8).readBigUInt64LE(),
    deadline: await clock(world.connection) + (local ? 30 : 240),
    windows: local ? localWindows : devnetWindows,
    ...extra,
  });
}

async function collect(fixture, contributions) {
  for (const [index, value] of contributions.entries()) {
    const owner = fixture.contributors[index].publicKey;
    const ata = ownerAta(fixture, owner);
    const beforeBalance = await balance(fixture, ata);
    await contribute(fixture, index, value);
    assert.equal(beforeBalance - await balance(fixture, ata), value, "Contribution debit");
  }
  const contributed = contributions.reduce((left, right) => left + right, 0n);
  assert.equal(await balance(fixture, fixture.vault), contributed, "Initial vault balance");
}

async function expire(fixture, index) {
  const state = await milestoneState(fixture, index);
  await waitForClock(fixture.connection, state.deadline.toNumber());
  await advance(fixture, index);
}

async function releaseApproved(fixture, index, evidenceBaseUrl, negativeTests) {
  const creatorAta = ownerAta(fixture, fixture.payer.publicKey);
  const before = await balance(fixture, creatorAta);
  if (negativeTests) {
    await assertRejected(() => release(fixture, index), "Payout before approval", "WrongState");
  }
  await evidence(fixture, index, evidenceBaseUrl);
  if (negativeTests) {
    await assertRejected(
      () => approve(fixture, index, fixture.contributors[1]), "Reviewer authority", "Unauthorized",
    );
  }
  if (!fixture.options.arbitration && !negativeTests) {
    await approveAndRelease(fixture, index);
    assert.equal(await balance(fixture, creatorAta) - before, index === 0 ? 300n : 700n, "Creator ATA credit");
    statusIs(await milestoneState(fixture, index), "paid");
    return;
  }
  await approve(fixture, index);
  if (fixture.options.arbitration) {
    statusIs(await milestoneState(fixture, index), "objection");
    if (negativeTests) {
      await assertRejected(() => release(fixture, index), "Payout during objection window", "WrongState");
    }
    await expire(fixture, index);
  }
  if (negativeTests) {
    await assertRejected(
      () => release(fixture, index, fixture.contributors[1].publicKey), "Immutable payout recipient", "Unauthorized",
    );
  }
  await release(fixture, index);
  assert.equal(await balance(fixture, creatorAta) - before, index === 0 ? 300n : 700n, "Creator ATA credit");
  statusIs(await milestoneState(fixture, index), "paid");
  if (negativeTests) {
    await assertRejected(() => release(fixture, index), "Duplicate payout", "WrongState");
  }
}

async function recover(fixture, order, amounts, negativeTests) {
  statusIs(await campaignState(fixture), "refunding");
  for (const index of order) {
    await claim(fixture, index, amounts[index]);
    if (negativeTests) {
      await assertRejected(() => claim(fixture, index, amounts[index]), "Duplicate refund", "AlreadyClaimed");
    }
  }
}

export async function cancelledCase(world, settings) {
  const {
    order, evidenceBaseUrl, local, dispute = false, silence = false, reviewerSilence = false,
    contributors = [600n, 400n], refunds = [420n, 280n], surplus = 0n,
    negativeTests = false,
  } = settings;
  const fixture = await start(world, local, { arbitration: dispute });
  if (negativeTests) {
    const wrongMint = await createMint(
      world.connection, world.payer, world.payer.publicKey, null, 0, undefined, { commitment },
    );
    await assertRejected(() => contribute(fixture, 0, 1_001n), "Funding cap", "TargetExceeded");
    await assertRejected(() => contribute(fixture, 0, 1n, wrongMint), "Campaign mint", "ConstraintHasOne");
  }
  await collect(fixture, contributors);
  await finalize(fixture);
  statusIs(await campaignState(fixture), "active");

  await releaseApproved(fixture, 0, evidenceBaseUrl, negativeTests);
  if (surplus > 0n) {
    await transfer(
      fixture.connection, fixture.payer, ownerAta(fixture, fixture.payer.publicKey),
      fixture.vault, fixture.payer, surplus, [], { commitment },
    );
  }
  assert.equal(await balance(fixture, fixture.vault), 700n + surplus, "Vault after first milestone");

  if (dispute || reviewerSilence) {
    await evidence(fixture, 1, evidenceBaseUrl);
    if (reviewerSilence) {
      await expire(fixture, 1);
    } else {
      await approve(fixture, 1);
      await openDispute(fixture, 1);
    }
    if (dispute) {
      statusIs(await milestoneState(fixture, 1), "resolving");
      if (negativeTests) {
        await assertRejected(() => release(fixture, 1), "Payout while a dispute is open", "WrongState");
      }
      if (silence) {
        await expire(fixture, 1);
      } else {
        await cancelDispute(fixture, 1);
      }
    }
  } else {
    await expire(fixture, 1);
    statusIs(await milestoneState(fixture, 1), "grace");
    await expire(fixture, 1);
  }
  statusIs(await milestoneState(fixture, 1), "cancelled");
  if (negativeTests) {
    await assertRejected(() => release(fixture, 1), "Payout after refund authorization", "WrongState");
  }

  await recover(fixture, order, refunds, negativeTests);
  const refunded = refunds[0] + refunds[1];
  assert.equal(await balance(fixture, fixture.vault), 700n + surplus - refunded, "Reconciled final vault");
  await assertLedger(fixture, 1_000n, 300n, refunded, 700n);
  return manifestEntry(fixture, dispute ? "dispute" : "expiry", order);
}

async function assertLedger(fixture, expectedContributed, expectedPaid, expectedRefunded, expectedSnapshot) {
  const campaign = await campaignState(fixture);
  for (const [actual, expected, field] of [
    [campaign.totalContributed, expectedContributed, "Contribution ledger"],
    [campaign.totalPaid, expectedPaid, "Payout ledger"],
    [campaign.totalRefunded, expectedRefunded, "Refund ledger"],
    [campaign.refundSnapshot, expectedSnapshot, "Immutable refund snapshot"],
    [campaign.refundDenominator, expectedSnapshot > 0n ? expectedContributed : 0n, "Refund denominator"],
  ]) {
    assert.equal(BigInt(actual.toString()), expected, field);
  }
}

async function failedFunding(world) {
  const deadline = await clock(world.connection) + 8;
  const fixture = await start(world, true, { deadline });
  await collect(fixture, [600n]);
  await assertRejected(() => finalize(fixture), "Early close with an unmet target", "WindowOpen");
  await waitForClock(world.connection, deadline);
  await finalize(fixture);
  await recover(fixture, [0], [600n], false);
  assert.equal(await balance(fixture, fixture.vault), 0n, "Failed campaign refunded in full");
  await assertLedger(fixture, 600n, 0n, 600n, 600n);
}

async function completedCampaign(world, evidenceBaseUrl) {
  const fixture = await start(world, true);
  await collect(fixture, [600n, 400n]);
  await finalize(fixture);
  await releaseApproved(fixture, 0, evidenceBaseUrl, false);
  statusIs(await milestoneState(fixture, 0), "paid");
  statusIs(await milestoneState(fixture, 1), "executing");
  assert.equal(await balance(fixture, fixture.vault), 700n);
  await releaseApproved(fixture, 1, evidenceBaseUrl, false);
  statusIs(await campaignState(fixture), "completed");
  await assertRejected(() => claim(fixture, 0, 0n), "Refund after full payment", "WrongState");
  assert.equal(await balance(fixture, fixture.vault), 0n, "Completed campaign fully paid");
  await assertLedger(fixture, 1_000n, 1_000n, 0n, 0n);
}

async function proposalPublication(world) {
  const sha256 = createHash("sha256").update('{"title":"Technical proposal fixture"}').digest();
  const proposal = { sha256, uri: "https://example.test/campaign.json" };
  const fixture = await start(world, true, { proposal });
  statusIs(await campaignState(fixture), "funding");
  const published = await proposalState(fixture);
  assert.ok(published.campaign.equals(fixture.campaign));
  assert.deepEqual(Buffer.from(published.sha256), sha256, "Published proposal SHA-256");
  assert.equal(published.uri, proposal.uri);
  await assert.rejects(() => publishProposal(fixture, {
    ...proposal, uri: "https://example.test/replacement.json",
  }), (error) => {
    const logs = (error?.logs ?? error?.transactionLogs ?? []).join("\n");
    assert.match(logs, /already in use|already initialized/i, "Existing proposal cannot be replaced");
    return true;
  });
  assert.equal((await proposalState(fixture)).uri, proposal.uri, "Immutable URL");

  const legacy = await start(world, true);
  await assertRejected(
    () => publishProposal(legacy, proposal, world.contributors[0]), "Proposal creator authority", "Unauthorized",
  );
  await contribute(legacy, 0, 1n);
  await assertRejected(
    () => publishProposal(legacy, proposal), "A proposal cannot be added after a contribution", "WrongState",
  );
  assert.equal(await world.connection.getAccountInfo(legacy.proposal, commitment), null);

  const nonce = randomBytes(8).readBigUInt64LE();
  const invalid = deriveCampaign(world, nonce);
  await assertRejected(() => start(world, true, {
    nonce, proposal: { ...proposal, uri: "http://example.test/insecure.json" },
  }), "Proposal HTTPS validation", "InvalidProposal");
  assert.equal(await world.connection.getAccountInfo(invalid.campaign, commitment), null, "Invalid proposal rolls back campaign creation");
  assert.equal(await world.connection.getAccountInfo(invalid.proposal, commitment), null);
}

async function startSecondMilestone(world, evidenceBaseUrl, arbitration = false) {
  const fixture = await start(world, true, {
    arbitration, windows: { ...localWindows, evidence: 24, review: 24, grace: 16, resolution: 24 },
  });
  await collect(fixture, [600n, 400n]);
  await finalize(fixture);
  await releaseApproved(fixture, 0, evidenceBaseUrl, false);
  statusIs(await milestoneState(fixture, 1), "executing");
  return fixture;
}

async function correctedSecondMilestone(world, evidenceBaseUrl) {
  const fixture = await startSecondMilestone(world, evidenceBaseUrl);
  const accounts = milestoneAccounts(fixture, 1);
  const requestGrace = (version) => call(fixture, "reviewMilestone", [1, version, variant("requestGrace")],
    { ...accounts, reviewer: fixture.reviewer.publicKey }, fixture.reviewer);
  await evidence(fixture, 1, evidenceBaseUrl);
  await requestGrace(1);
  statusIs(await milestoneState(fixture, 1), "grace");
  await evidence(fixture, 1, evidenceBaseUrl, fixture.payer, "hito-2-correccion.json");
  const revised = await milestoneState(fixture, 1);
  statusIs(revised, "review");
  assert.equal(revised.evidenceVersion, 2);
  await assertRejected(() => approveAndRelease(fixture, 1, 1), "Stale second milestone evidence", "StaleEvidence");
  await assertRejected(() => requestGrace(2), "Second grace request", "GraceAlreadyUsed");
  assert.equal(await balance(fixture, fixture.vault), 700n);
  await approveAndRelease(fixture, 1, 2);
  statusIs(await campaignState(fixture), "completed");
  assert.equal(await balance(fixture, fixture.vault), 0n);
  await assertLedger(fixture, 1_000n, 1_000n, 0n, 0n);
}

async function arbitrationResolution(world, evidenceBaseUrl, requestCorrection) {
  const fixture = await startSecondMilestone(world, evidenceBaseUrl, true);
  const accounts = milestoneAccounts(fixture, 1);
  const resolve = (version, decision) => call(fixture, "resolveDispute", [1, version, variant(decision)],
    { ...accounts, arbitrator: fixture.arbitrator.publicKey }, fixture.arbitrator);
  await evidence(fixture, 1, evidenceBaseUrl);
  await approve(fixture, 1);
  statusIs(await milestoneState(fixture, 1), "objection");
  await openDispute(fixture, 1);
  statusIs(await milestoneState(fixture, 1), "resolving");

  const contributor = fixture.contributors[1];
  const hash = createHash("sha256").update("Technical dispute evidence").digest();
  const signature = await call(fixture, "appendDisputeEvidence",
    [1, [...hash], new URL("hito-2.json", evidenceBaseUrl).href],
    { ...accounts, contributor: contributor.publicKey, contribution: fixture.contributions[1] }, contributor);
  const transaction = await fixture.connection.getTransaction(signature, { commitment });
  assert.ok(transaction?.meta?.logMessages);
  const events = [...new anchor.EventParser(fixture.program.programId, fixture.program.coder)
    .parseLogs(transaction.meta.logMessages)];
  assert.ok(events.some(({ data }) => data.contributor.equals(contributor.publicKey) && data.index === 1));

  if (requestCorrection) {
    await resolve(1, "requestGrace");
    statusIs(await milestoneState(fixture, 1), "grace");
    await evidence(fixture, 1, evidenceBaseUrl, fixture.payer, "hito-2-correccion.json");
    statusIs(await milestoneState(fixture, 1), "resolving");
    await assertRejected(() => resolve(1, "release"), "Stale arbitration decision", "StaleEvidence");
  }
  await resolve(requestCorrection ? 2 : 1, "release");
  statusIs(await milestoneState(fixture, 1), "payable");
  await release(fixture, 1);
  statusIs(await campaignState(fixture), "completed");
  assert.equal(await balance(fixture, fixture.vault), 0n);
  await assertLedger(fixture, 1_000n, 1_000n, 0n, 0n);
}

export const localScenarioGroups = ["recaudacion", "cierre", "subsanacion", "vencimiento", "arbitraje", "devoluciones"];

export async function localAcceptance(world, evidenceBaseUrl, selected) {
  const options = { local: true, evidenceBaseUrl };
  const runs = {
    recaudacion: [
      ["Atomic and immutable proposal", () => proposalPublication(world)],
      ["600 + 400 activates the first milestone", async () => {
        const fixture = await start(world, true);
        await collect(fixture, [600n, 400n]);
        await finalize(fixture);
        statusIs(await campaignState(fixture), "active");
        statusIs(await milestoneState(fixture, 0), "executing");
        statusIs(await milestoneState(fixture, 1), "pending");
      }],
      ["Missed target and full refund", () => failedFunding(world)],
    ],
    cierre: [["Both milestones paid atomically", () => completedCampaign(world, evidenceBaseUrl)]],
    subsanacion: [["Corrected version required and grace usable once", () => correctedSecondMilestone(world, evidenceBaseUrl)]],
    vencimiento: [
      ["Delivery expires into grace, then refunds", () => cancelledCase(world, { ...options, order: [0, 1], negativeTests: true })],
      ["Reviewer silence without arbitration authorizes refunds", () => cancelledCase(world, { ...options, order: [0, 1], reviewerSilence: true })],
    ],
    arbitraje: [
      ["Contributor evidence and arbitrator releases", () => arbitrationResolution(world, evidenceBaseUrl, false)],
      ["Arbitrator requests correction and verifies the new evidence", () => arbitrationResolution(world, evidenceBaseUrl, true)],
      ["Objection freezes payment, arbitrator cancels", () => cancelledCase(world, { ...options, order: [0, 1], dispute: true, negativeTests: true })],
      ["Reviewer and arbitrator silence expires into refunds", () => cancelledCase(world, {
        ...options, order: [1, 0], dispute: true, reviewerSilence: true, silence: true,
      })],
    ],
    devoluciones: [
      ["Refunds A → B with duplicate claim protection", () => cancelledCase(world, { ...options, order: [0, 1], negativeTests: true })],
      ["Refunds B → A with identical amounts", () => cancelledCase(world, { ...options, order: [1, 0] })],
      ["Whole-token rounding and out-of-band tokens", () => cancelledCase(world, {
        ...options, order: [1, 0], contributors: [333n, 667n], refunds: [233n, 466n], surplus: 13n,
      })],
    ],
  };
  for (const group of selected ? [selected] : localScenarioGroups) {
    for (const [label, run] of runs[group]) {
      await run();
      console.log(`PASS · ${group} · ${label}`);
    }
  }
}
