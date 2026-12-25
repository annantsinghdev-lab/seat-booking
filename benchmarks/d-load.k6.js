// k6 script: 50 users keep reading the seats of one event for 60 seconds.
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 50,
  duration: '60s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  const res = http.get(`http://backend:3000/events/${__ENV.EVENT_ID}/seats`);
  check(res, {
    'status is 200': (r) => r.status === 200,
    'has 100 seats': (r) => r.status === 200 && r.json('seats').length === 100,
  });
}
