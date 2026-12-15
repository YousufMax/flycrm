import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 10,
  duration: '10s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  const webRes = http.get('http://localhost:3005/login');
  check(webRes, { 'web status 200': (r) => r.status === 200 });

  const apiRes = http.get('http://localhost:4000/api/v1/health');
  check(apiRes, { 'api health 200': (r) => r.status === 200 });

  sleep(0.5);
}
