-- Return the verified views recorded at approval and the approved clip count.
CREATE OR REPLACE FUNCTION public.campaign_performance(p_campaign_id UUID)
RETURNS TABLE (
  approval_date DATE, views NUMERIC, approved_clips NUMERIC,
  total_views NUMERIC, total_approved_clips BIGINT
)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH bounds AS (
    SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Dhaka')::date - 29 AS first_day
    FROM public.campaigns
    WHERE id = p_campaign_id AND status IN ('ACTIVE', 'PAUSED', 'COMPLETED')
  ),
  approvals AS (
    SELECT COALESCE(e.approved_at, r.created_at) AS approved_at,
           COALESCE(e.views, v.views_count, 0) AS views
    FROM bounds CROSS JOIN public.submissions AS s
    LEFT JOIN public.earnings AS e
      ON e.submission_id = s.id AND e.campaign_id = s.campaign_id AND e.status IN ('APPROVED', 'PAID')
    LEFT JOIN LATERAL (
      SELECT created_at FROM public.submission_reviews
      WHERE submission_id = s.id AND decision = 'APPROVED' AND e.approved_at IS NULL
      ORDER BY created_at
      LIMIT 1
    ) AS r ON true
    LEFT JOIN LATERAL (
      SELECT views_count FROM public.clip_views
      WHERE submission_id = s.id AND e.views IS NULL AND verified_at <= COALESCE(e.approved_at, r.created_at)
      ORDER BY verified_at DESC, id DESC
      LIMIT 1
    ) AS v ON true
    WHERE s.campaign_id = p_campaign_id AND s.status = 'APPROVED'
  ),
  totals AS (
    -- An approved clip still counts when a legacy record has no dated approval.
    SELECT COALESCE(SUM(views), 0) AS views, COUNT(*) AS approved_clips FROM approvals
  ),
  day_totals AS (
    -- Include approvals from before the display window in its opening balance.
    SELECT GREATEST((a.approved_at AT TIME ZONE 'Asia/Dhaka')::date, b.first_day) AS approval_date,
           SUM(a.views) AS views,
           COUNT(*) AS approved_clips
    FROM approvals AS a CROSS JOIN bounds AS b
    WHERE a.approved_at <= CURRENT_TIMESTAMP
    GROUP BY 1
  ),
  days AS (
    SELECT first_day + offset_days AS approval_date
    FROM bounds CROSS JOIN generate_series(0, 29) AS offsets(offset_days)
  )
  SELECT d.approval_date,
         SUM(COALESCE(t.views, 0)) OVER (ORDER BY d.approval_date),
         SUM(COALESCE(t.approved_clips, 0)) OVER (ORDER BY d.approval_date),
         totals.views,
         totals.approved_clips
  FROM days AS d
  LEFT JOIN day_totals AS t ON t.approval_date = d.approval_date
  CROSS JOIN totals
  ORDER BY d.approval_date;
$$;

REVOKE ALL ON FUNCTION public.campaign_performance(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.campaign_performance(UUID) TO service_role;
