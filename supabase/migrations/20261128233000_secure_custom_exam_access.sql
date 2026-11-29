-- Keep custom exam answer keys private. Public share-code access is served
-- through the custom-exam Edge Function, which returns questions without answers.
DROP POLICY IF EXISTS "Anyone can view custom exams" ON public.custom_exams;
DROP POLICY IF EXISTS "Creators can view own exams" ON public.custom_exams;
CREATE POLICY "Creators can view own exams"
  ON public.custom_exams FOR SELECT TO authenticated
  USING ((select auth.uid()) = creator_id);

REVOKE SELECT ON public.custom_exams FROM anon;
GRANT SELECT ON public.custom_exams TO authenticated;

-- Students submit only their answers to the Edge Function. The server grades
-- submissions and writes results using its service-role client.
DROP POLICY IF EXISTS "Anyone can insert results" ON public.custom_exam_results;
DROP POLICY IF EXISTS "Anyone can view results" ON public.custom_exam_results;
DROP POLICY IF EXISTS "Exam creators can view results" ON public.custom_exam_results;
CREATE POLICY "Exam creators can view results"
  ON public.custom_exam_results FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.custom_exams e
      WHERE e.id = custom_exam_results.exam_id
        AND e.creator_id = (select auth.uid())
    )
  );

REVOKE ALL ON public.custom_exam_results FROM anon, authenticated;
GRANT SELECT ON public.custom_exam_results TO authenticated;
