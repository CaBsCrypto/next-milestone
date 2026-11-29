export type ForecastChoice = 'yes' | 'no';
export type ForecastResult = 'open' | 'waiting' | 'yes' | 'no' | 'unverifiable';
export type ForecastSummary = {
  state: ForecastResult;
  deadline: number | null;
  yes: number;
  no: number;
  choice: ForecastChoice | null;
  point: number | null;
  deliverySignature?: string;
};

export type Submission = { signature: string; hash: string; time: number | null };

export function originalDeadline(hard: number, windows: { review: number; grace: number; objection: number; resolution: number }) {
  return hard > 0 ? hard - 2 * windows.review - windows.grace - windows.objection - 2 * windows.resolution : null;
}

export function forecastWindow(
  milestone: { status: string; version: number; hash: string; deadline: number | null },
  clock: number,
  submissions: Submission[] | null,
) {
  const { status, deadline, version, hash } = milestone;
  const history = submissions?.length === version ? submissions : null;
  const first = history?.[0];
  const final = history?.at(-1);
  const close = version === 0 ? deadline
    : deadline !== null && first?.time != null ? Math.min(deadline, first.time) : null;
  let state: ForecastResult = 'waiting';
  if (status === 'cancelled' && deadline !== null) state = close !== null ? 'no' : 'unverifiable';
  else if (status === 'paid') {
    state = close !== null && deadline !== null && final?.time != null && final.hash === hash
      ? final.time < deadline ? 'yes' : 'no'
      : 'unverifiable';
  } else if (status === 'executing' && version === 0 && deadline !== null && clock < deadline) {
    state = 'open';
  }
  return { state, close, deliverySignature: status === 'paid' && final?.hash === hash ? final.signature : undefined };
}
