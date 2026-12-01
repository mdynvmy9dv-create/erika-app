export const photoAssessmentLabel="assessment-swimwear-v1";
export const photoAssessmentSeed=62741;
export const photoRegressionLabels=[
  "assessment-bikini-front-v1","assessment-bikini-rear-v1",
  "assessment-lingerie-front-v1","assessment-lingerie-rear-v1",
] as const;
export const engineStudyLabels=["assessment-engine-baseline-v1","assessment-engine-candidate-v1"] as const;
export const photoAssessmentLabels=[photoAssessmentLabel,...photoRegressionLabels,...engineStudyLabels] as const;

export function isPhotoAssessment(value:unknown) {
  return photoAssessmentLabels.some(label=>label===value);
}

export const assessmentFilter="("+photoAssessmentLabels.join(",")+")";
export const personalPhotoQuery="&or=(comparison_label.is.null,comparison_label.not.in."+assessmentFilter+")";
