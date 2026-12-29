from io import BytesIO
from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from .models import Lead, LeadFile
from .services import validate_files

@override_settings(
    SECURE_SSL_REDIRECT=False, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    EMAIL_HOST="localhost", DEFAULT_FROM_EMAIL="notifications@example.invalid",
    LEAD_RECIPIENT="owner@example.invalid", TURNSTILE_SECRET="test-secret",
)
class LeadSubmissionTests(TestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()

    def payload(self, **kw):
        data = {
            "name":"Тестовый клиент", "phone":"+79990000000", "email":"",
            "service":"Ремонт", "message":"Требуется отделка", "estimate":"-",
            "cf-turnstile-response":"valid-test-token",
        }
        data.update(kw)
        return data

    @patch("leads.views.verify_turnstile", return_value=True)
    def test_submit_with_pdf_sends_email_and_keeps_private_file(self, _verify):
        from django.core import mail
        from django.test import override_settings
        import tempfile
        with tempfile.TemporaryDirectory() as temp:
            with override_settings(PRIVATE_UPLOAD_ROOT=temp):
                upload = SimpleUploadedFile("estimate.pdf", b"%PDF-1.4\nexample", content_type="application/pdf")
                response = self.client.post(reverse("lead-create"), self.payload(files=upload))
                self.assertEqual(response.status_code, 201)
                self.assertTrue(response.json()["email_sent"])
                self.assertEqual(Lead.objects.count(), 1)
                self.assertEqual(LeadFile.objects.count(), 1)
                self.assertEqual(len(mail.outbox), 1)
                self.assertEqual(len(mail.outbox[0].attachments), 1)
                self.assertNotIn("owner@example.invalid", response.content.decode())

    @patch("leads.views.verify_turnstile", return_value=True)
    def test_reject_spoofed_file(self, _verify):
        upload = SimpleUploadedFile("estimate.pdf", b"not a pdf", content_type="application/pdf")
        response = self.client.post(reverse("lead-create"), self.payload(files=upload))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Lead.objects.count(), 0)

    @patch("leads.views.verify_turnstile", return_value=False)
    def test_reject_invalid_turnstile(self, _verify):
        response = self.client.post(reverse("lead-create"), self.payload())
        self.assertEqual(response.status_code, 403)
        self.assertEqual(Lead.objects.count(), 0)

    @override_settings(EMAIL_HOST="")
    @patch("leads.views.verify_turnstile", return_value=True)
    def test_saved_when_smtp_unavailable(self, _verify):
        response = self.client.post(reverse("lead-create"), self.payload())
        self.assertEqual(response.status_code, 202)
        self.assertFalse(response.json()["email_sent"])
        self.assertEqual(Lead.objects.count(), 1)

    def test_staff_only_attachment_download(self):
        # Authentication is enforced before looking up the private file.
        response = self.client.get(reverse("lead-file-download", args=[123]))
        self.assertEqual(response.status_code, 302)
        self.assertIn("/admin/login/", response["Location"])

    @override_settings(TURNSTILE_SITE_KEY="")
    def test_contact_page_does_not_expose_recipient(self):
        response = self.client.get(reverse("request-page"))
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("owner@example.invalid", response.content.decode())
        self.assertContains(response, "disabled")
