import assert from "node:assert/strict";
import {test} from "node:test";
import {isPhotoAssessment,personalPhotoQuery,photoAssessmentLabels,photoRegressionLabels} from "../lib/photo-assessment.ts";

test("only known synthetic assessments are excluded from normal photo timelines",()=>{
  assert.equal(photoRegressionLabels.length,4);
  for (const label of photoAssessmentLabels) {
    assert.ok(isPhotoAssessment(label));
    assert.ok(personalPhotoQuery.includes(label));
  }
  for (const label of [null, "everyday-v2", "assessment-unrecognized"]) assert.equal(isPhotoAssessment(label),false);
  assert.match(personalPhotoQuery,/comparison_label.is.null/);
});
