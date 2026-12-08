const express = require('express');
const controller = require('../controllers/financeController');
const router = express.Router();

router.get('/dashboard', controller.dashboard);
router.get('/suggestions', controller.suggestions);
router.get('/reports', controller.reports);
router.get('/payments', controller.listPayments);
router.post('/payments', controller.createPayment);
router.get('/:resource', controller.list);
router.post('/:resource', controller.create);
router.put('/:resource/:id', controller.update);
router.delete('/:resource/:id', controller.remove);

module.exports = router;
