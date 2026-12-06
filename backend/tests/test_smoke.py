"""API smoke coverage with disposable PostgreSQL and mocked providers."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import datetime, timedelta, timezone
from os import environ
import re
from unittest import TestCase
from unittest.mock import patch
from urllib.parse import urlsplit, parse_qs

from fastapi.testclient import TestClient
from sqlalchemy import inspect
from sqlalchemy.engine import make_url


class CampusStaySmokeTest(TestCase):
    def test_student_application_workflow(self):
        database_url = environ.get("DATABASE_URL")
        self.assertTrue(database_url, "Set DATABASE_URL to a fresh local campusstay_test database.")
        url = make_url(database_url)
        self.assertIn(url.host, {"127.0.0.1", "localhost", "::1"})
        self.assertEqual(url.database, "campusstay_test")

        from app import database, models
        from app.core import email_utils
        from app.core.security import create_access_token, hash_password
        from app.main import app
        from app.routers import admin, applications
        self.addCleanup(database.engine.dispose)

        with TestClient(app) as client:
            assert client.get('/health').json()['status'] == 'healthy'
            assert client.head('/health').status_code == 200
            assert client.head('/').status_code == 200
            assert client.get('/').headers['strict-transport-security'].startswith('max-age=')
            assert client.get('/openapi.json').status_code == 200
            assert set(inspect(database.engine).get_table_names()) == set(models.Base.metadata.tables)
            assert client.get('/admin/stats').status_code == 401
            assert client.get('/public/metrics').json() == {'listings': 0, 'verified_students': 0}

            def ok(response, status=200):
                assert response.status_code == status, (response.request.url.path, response.status_code)
                return response.json()

            def login(email, password):
                return client.post('/auth/login', data={'username': email, 'password': password})

            def auth_headers(email, password, role):
                session = ok(login(email, password))
                assert session['role'] == role
                return {'Authorization': f"Bearer {session['access_token']}"}

            admin_email, student_email = 'smoke-admin@example.com', 'smoke-student@example.com'
            password, new_password = 'sample-local-password', 'new-sample-local-password'
            with database.SessionLocal() as db:
                db.add(models.Admin(email=admin_email, full_name='Sample Admin', hashed_password=hash_password(password)))
                db.commit()

            with ExitStack() as stack:
                send = stack.enter_context(patch.object(email_utils.resend.Emails, 'send', return_value={'id': 'smoke-email'}))
                property_upload = stack.enter_context(patch.object(admin.s3_client, 'put_object'))
                document_upload = stack.enter_context(patch.object(applications.s3_client, 'put_object'))

                def mail_token(fragment):
                    body = send.call_args.args[0]['text']
                    link = next(re.finditer(r'http[^\s]+', body)).group()
                    route, _, query = urlsplit(link).fragment.partition('?')
                    assert route == fragment
                    return parse_qs(query)['token'][0]

                assert login(admin_email, 'wrong-password').status_code == 401
                admin_headers = auth_headers(admin_email, password, 'admin')
                ok(client.post('/auth/register', json={
                    'full_name': 'Sample Student', 'email': student_email, 'phone_number': '0105550100',
                    'student_number': '123456789', 'campus': 'Pretoria Campus', 'password': password,
                }))
                assert login(student_email, password).status_code == 403
                token = mail_token('/verify-email')
                with database.SessionLocal() as db:
                    student = db.query(models.Student).filter_by(email=student_email).one()
                    assert student.verification_token != token
                    assert len(student.verification_token) == 64

                # A link preview cannot verify the account or issue a session.
                assert client.get('/auth/verify-email', params={'token': token}).status_code == 405
                assert login(student_email, password).status_code == 403
                assert client.get('/public/metrics').json()['verified_students'] == 0

                def redeem():
                    return client.post('/auth/verify-email', json={'token': token})

                with ThreadPoolExecutor(max_workers=2) as executor:
                    responses = list(executor.map(lambda _: redeem(), range(2)))
                assert sorted(response.status_code for response in responses) == [200, 409]
                success = next(response for response in responses if response.status_code == 200)
                student_session = ok(success)
                assert student_session['role'] == 'student'
                assert success.headers['cache-control'] == 'no-store'
                student_headers = {'Authorization': f"Bearer {student_session['access_token']}"}
                assert auth_headers(student_email, password, 'student')
                replay = redeem()
                assert replay.status_code == 409
                assert 'already been used' in replay.json()['detail']
                assert 'access_token' not in replay.json()
                assert client.get('/admin/stats', headers=student_headers).status_code == 403
                assert client.get('/applications/my-applications', headers=admin_headers).status_code == 403
                assert client.get('/students/applications/my-applications', headers=admin_headers).status_code == 403
                ok(client.get('/admin/stats', headers=admin_headers))
                ok(client.get('/auth/me', headers=student_headers))

                item = ok(client.post('/admin/properties', headers=admin_headers, data={
                    'title': 'Sample Listing', 'address': '1 Sample Road', 'available_flats': 2,
                    'space_per_student': 15, 'campus_intake': 'Pretoria Campus',
                }, files={'images': ('sample.png', b'sample image', 'image/png')}))
                property_id = item['property_id']
                assert property_upload.call_args.kwargs['Key'].startswith(f'properties/{property_id}/')
                assert ok(client.get('/students/properties'))
                ok(client.get(f'/students/properties/{property_id}'))
                metrics = client.get('/public/metrics')
                assert metrics.json() == {'listings': 1, 'verified_students': 1}
                assert metrics.headers['cache-control'] == 'public, max-age=60'

                item = ok(client.post('/students/applications/my-applications', headers=student_headers,
                                      json={'property_id': property_id, 'notes': 'Sample application'}))
                app_id = item['application_id']
                assert ok(client.get('/students/applications/my-applications', headers=student_headers))
                result = ok(client.put(f'/students/applications/my-applications/{app_id}', headers=student_headers,
                                       files={'id_copy': ('sample.pdf', b'%PDF-1.4\n', 'application/pdf')}))
                assert result['id_copy'].startswith(applications.R2_PUBLIC_URL + '/documents/')
                document_upload.assert_called_once()
                ok(client.get(f'/admin/applications/{app_id}', headers=admin_headers))
                ok(client.post(f'/admin/applications/{app_id}/approved', headers=admin_headers))
                assert send.call_count == 3

                ok(client.post('/auth/forgot-password', json={'email': student_email}))
                ok(client.post('/auth/reset-password', json={
                    'token': mail_token('/reset-password'), 'new_password': new_password,
                }))
                auth_headers(student_email, new_password, 'student')

                second_email = 'smoke-expired@example.com'
                ok(client.post('/auth/register', json={
                    'full_name': 'Sample Expired', 'email': second_email, 'phone_number': '0105550101',
                    'student_number': '123456788', 'campus': 'Pretoria Campus', 'password': password,
                }))
                expired = mail_token('/verify-email')
                with database.SessionLocal() as db:
                    student = db.query(models.Student).filter_by(email=second_email).one()
                    student.verification_token_expires = datetime.now(timezone.utc) - timedelta(seconds=1)
                    db.commit()
                assert client.post('/auth/verify-email', json={'token': expired}).status_code == 410
                assert client.post('/auth/verify-email', json={'token': 'invalid'}).status_code == 400
                sent_before = send.call_count
                resend = client.post('/auth/resend-verification', json={'email': second_email})
                assert resend.status_code == 200
                fresh = mail_token('/verify-email')
                assert fresh != expired
                assert send.call_count == sent_before + 1
                assert client.post('/auth/resend-verification', json={'email': second_email}).json() == resend.json()
                assert client.post('/auth/resend-verification', json={'email': 'unknown@example.com'}).json() == resend.json()
                assert send.call_count == sent_before + 1
                assert client.post('/auth/verify-email', json={'token': expired}).status_code == 400
                assert client.post('/auth/verify-email', json={'token': fresh}).status_code == 200

                legacy_email = 'smoke-legacy@example.com'
                legacy_token = create_access_token({'sub': legacy_email, 'type': 'email_verification'})
                with database.SessionLocal() as db:
                    db.add(models.Student(
                        email=legacy_email, full_name='Legacy Signup', phone_number='0105550102',
                        student_number='123456787', campus='Pretoria Campus', hashed_password=hash_password(password),
                        verification_token=legacy_token,
                        verification_token_expires=datetime.now(timezone.utc) + timedelta(hours=1),
                    ))
                    db.commit()
                assert client.post('/auth/verify-email', json={'token': legacy_token}).status_code == 200
                assert client.post('/auth/verify-email', json={'token': legacy_token}).status_code == 409
