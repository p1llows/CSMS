/**
 * Compute the net penalty delta for a single student on a single event.
 * Positive values increase penalty; negative values deduct from penalty.
 */
function computeEventPenaltyDelta(event, record) {
  const isMandatory = event?.is_mandatory !== false;
  const penaltyHours = Math.max(0, Number(event?.penalty_hours || 0));
  const deductionHours = Math.max(0, Number(event?.deduction_hours || 0));
  const isMultiSession =
    event?.is_multi_session !== undefined && event?.is_multi_session !== null
      ? Boolean(event.is_multi_session)
      : (event?.type || '').toString().toUpperCase() !== 'FRC';
  const allowHalfCredit = isMultiSession && Boolean(event?.allow_half_credit);

  const status = (record?.status || 'absent').toString().toLowerCase();
  if (status === 'present') {
    return isMandatory ? 0 : -deductionHours;
  }

  if (allowHalfCredit && record) {
    const amComplete = Boolean(record.am_in && record.am_out);
    const pmComplete = Boolean(record.pm_in && record.pm_out);
    if (amComplete && pmComplete) {
      return isMandatory ? 0 : -deductionHours;
    }
    if (amComplete !== pmComplete) {
      return isMandatory ? Math.ceil(penaltyHours / 2) : -Math.floor(deductionHours / 2);
    }
  }

  return isMandatory ? penaltyHours : 0;
}

module.exports = { computeEventPenaltyDelta };
