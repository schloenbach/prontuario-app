# Amazon Linux 2023 arm64 mais recente (a instância não é recriada quando sai uma AMI nova;
# atualizações de segurança são aplicadas semanalmente pelo próprio servidor).
data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

# Disco do banco separado do sistema: a instância pode ser recriada sem perder dados.
resource "aws_ebs_volume" "data" {
  availability_zone = local.az
  size              = var.data_volume_gb
  type              = "gp3"
  encrypted         = true
  tags              = { Name = "${var.name}-data" }

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_instance" "app" {
  ami                         = data.aws_ssm_parameter.al2023_arm64.value
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.web.id]
  iam_instance_profile        = aws_iam_instance_profile.instance.name
  associate_public_ip_address = true
  monitoring                  = false # monitoramento detalhado é pago

  # t4g sem créditos ilimitados: nunca gera cobrança extra de CPU
  credit_specification {
    cpu_credits = "standard"
  }

  metadata_options {
    http_tokens                 = "required" # IMDSv2
    http_put_response_hop_limit = 2          # contêineres (SDK da AWS) alcançam o IMDS
    http_endpoint               = "enabled"
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_gb
    encrypted             = true
    delete_on_termination = true
  }

  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    region                 = var.region
    param_prefix           = var.param_prefix
    site_domain            = var.site_domain
    backup_bucket          = aws_s3_bucket.backups.bucket
    ecr_repository_url     = aws_ecr_repository.app.repository_url
    data_volume_id         = aws_ebs_volume.data.id
    compose_version        = var.compose_version
    compose_sha256_aarch64 = var.compose_sha256_aarch64
  })

  tags = { Name = var.name }

  lifecycle {
    ignore_changes = [ami, user_data]
  }
}

resource "aws_volume_attachment" "data" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.data.id
  instance_id = aws_instance.app.id
}

# IP fixo (para apontar o domínio depois)
resource "aws_eip" "app" {
  domain   = "vpc"
  instance = aws_instance.app.id
  tags     = { Name = var.name }
}
