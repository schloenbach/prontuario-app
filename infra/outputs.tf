output "public_ip" {
  description = "IP fixo do servidor (aponte o registro A do domínio para ele)."
  value       = aws_eip.app.public_ip
}

output "url" {
  description = "Endereço da aplicação."
  value       = var.site_domain != "" ? "https://${var.site_domain}" : "https://${replace(aws_eip.app.public_ip, ".", "-")}.sslip.io"
}

output "instance_id" {
  value = aws_instance.app.id
}

output "ecr_repository_url" {
  value = aws_ecr_repository.app.repository_url
}

output "backup_bucket" {
  value = aws_s3_bucket.backups.bucket
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}
