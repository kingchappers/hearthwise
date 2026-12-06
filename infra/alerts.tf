# ============================================================================
# Sign-up and security alerts
#
# One SNS topic. The API Lambda publishes security events to it (household created, invite accepted, and so on), and the
# Auth0 first-login Action publishes "user_first_seen" using the hand-made access key of the hearthwise-auth0-alerts IAM user
# (infra/initialSetup). Messages carry ids and the event type, never emails or names.
#
# The email subscription is created only when alert_email is set, and stays "pending" until the owner clicks the confirmation
# link AWS sends. Until then, nothing is delivered.
# ============================================================================

resource "aws_sns_topic" "alerts" {
  name = "${var.app_name}-alerts"

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.alert_email != "" ? 1 : 0
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# The API Lambda may publish to this topic and nothing else.
resource "aws_iam_role_policy" "api_alerts" {
  name = "${var.app_name}-api-alerts"
  role = aws_iam_role.api_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["sns:Publish"]
        Resource = aws_sns_topic.alerts.arn
      }
    ]
  })
}

output "alerts_topic_arn" {
  value       = aws_sns_topic.alerts.arn
  description = "ARN of the alerts topic. Set it as the ALERT_TOPIC_ARN secret of the Auth0 first-login Action."
}

# ============================================================================
# Error alarms
#
# With the app's files off Lambda there are no Lambda logs for a static-file failure, so the front door is watched from the
# outside: CloudFront's own 5xx rate, API Gateway's 5xx count, and any Lambda throttle on the API. Each alarm mails the alerts
# address. A quiet period is "not breaching", so a household that is asleep does not raise one.
# ============================================================================

resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  alarm_name          = "${var.app_name}-api-5xx"
  alarm_description   = "API Gateway answered five or more server errors in five minutes"
  namespace           = "AWS/ApiGateway"
  metric_name         = "5xx"
  dimensions          = { ApiId = aws_apigatewayv2_api.app.id }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 5
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }
}

resource "aws_cloudwatch_metric_alarm" "api_throttles" {
  alarm_name          = "${var.app_name}-api-throttled"
  alarm_description   = "The API Lambda was throttled: the account's Lambda concurrency is used up"
  namespace           = "AWS/Lambda"
  metric_name         = "Throttles"
  dimensions          = { FunctionName = aws_lambda_function.api.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }
}

# The static Lambda is what was being throttled, and it serves the site until the front door takes over (phase 2) and is removed
# (phase 3). Delete this alarm with it.
resource "aws_cloudwatch_metric_alarm" "static_throttles" {
  alarm_name          = "${var.app_name}-static-throttled"
  alarm_description   = "The static file Lambda was throttled: people may see Service Unavailable"
  namespace           = "AWS/Lambda"
  metric_name         = "Throttles"
  dimensions          = { FunctionName = aws_lambda_function.app.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }
}

# CloudFront publishes its metrics in us-east-1, and an alarm can only notify a topic in its own region, so this one has a topic
# there. It mails the same address.
resource "aws_sns_topic" "alerts_cdn" {
  provider = aws.us_east_1
  name     = "${var.app_name}-alerts-cdn"

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }
}

resource "aws_sns_topic_subscription" "email_cdn" {
  provider  = aws.us_east_1
  count     = var.alert_email != "" ? 1 : 0
  topic_arn = aws_sns_topic.alerts_cdn.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# Only CloudWatch, only for alarms in this account, may publish to it.
data "aws_iam_policy_document" "alerts_cdn" {
  statement {
    sid       = "AllowThisAccountsAlarms"
    effect    = "Allow"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.alerts_cdn.arn]

    principals {
      type        = "Service"
      identifiers = ["cloudwatch.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_sns_topic_policy" "alerts_cdn" {
  provider = aws.us_east_1
  arn      = aws_sns_topic.alerts_cdn.arn
  policy   = data.aws_iam_policy_document.alerts_cdn.json
}

resource "aws_cloudwatch_metric_alarm" "cdn_5xx" {
  provider            = aws.us_east_1
  alarm_name          = "${var.app_name}-cdn-5xx"
  alarm_description   = "CloudFront answered 5% or more of requests with a server error for ten minutes"
  namespace           = "AWS/CloudFront"
  metric_name         = "5xxErrorRate"
  dimensions          = { DistributionId = aws_cloudfront_distribution.site.id, Region = "Global" }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 5
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts_cdn.arn]

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }
}
