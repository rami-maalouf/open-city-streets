SELECT d.number AS plate, COALESCE(d.username, p.name) AS name,
  COUNT(*) FILTER (WHERE r.reported_at > unixepoch() - 7 * 86400) AS reporters_last_7_days,
  COUNT(*) AS reporters_last_90_days,
  datetime(MAX(r.reported_at), 'unixepoch') AS last_report_utc
FROM voice_reports r JOIN players p ON p.id = r.player_id JOIN driver_profiles d ON d.player_id = p.id
GROUP BY p.id
ORDER BY reporters_last_7_days DESC, last_report_utc DESC;
